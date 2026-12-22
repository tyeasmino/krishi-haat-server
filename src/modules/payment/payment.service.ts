import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { ObjectId } from "mongodb";

// sslcommerz-lts is CommonJS with no type declarations. Load it via
// createRequire so CI builders (Vercel) never fail with TS7016 on a static
// untyped import; ambient types still live in src/types/sslcommerz-lts.d.ts.
const require = createRequire(import.meta.url);
type SslResponse = Record<string, unknown>;
type SslPaymentClient = new (
  storeId: string,
  storePassword: string,
  isLive?: boolean,
) => {
  init(data: Record<string, string | number | boolean | undefined>): Promise<SslResponse>;
  validate(data: { val_id: string }): Promise<SslResponse>;
};
const SSLCommerzPayment = require("sslcommerz-lts") as SslPaymentClient;
import { db } from "../../config/db.ts";
import type { AuthUser } from "../../middlewares/auth.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import { buildPagination, parsePagination } from "../../utils/pagination.ts";
import { orderCollection } from "../order/order.model.ts";
import orderService from "../order/order.service.ts";
import {
  CALLBACK_BASE_URL,
  hasSslCredentials,
  SSL_IS_LIVE,
  SSL_STORE_ID,
  SSL_STORE_PASSWORD,
} from "./payment.config.ts";
import {
  PAYMENT_CURRENCY,
  PAYMENT_STATUSES,
  paymentsCollection,
  type Payment,
  type PaymentStatus,
} from "./payment.model.ts";

const asString = (value: unknown, fallback = "") =>
  typeof value === "string" && value.trim() ? value.trim() : fallback;

const asNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

function toObjectId(id: unknown, label = "id") {
  const value = asString(id);
  if (!ObjectId.isValid(value)) throw new AppError(400, `Invalid ${label}.`);
  return new ObjectId(value);
}

function sslClient() {
  return new SSLCommerzPayment(SSL_STORE_ID, SSL_STORE_PASSWORD, SSL_IS_LIVE);
}

/**
 * Use the official SDK validator. It sends the `v=1` and `format=json`
 * parameters SSLCommerz expects and targets the same host as init.
 */
async function validateWithSsl(valId: string): Promise<SslResponse> {
  try {
    return (await sslClient().validate({ val_id: valId })) as SslResponse;
  } catch {
    throw new AppError(502, "Could not validate the payment right now.");
  }
}

/** Step 2 of the payment flow: create a gateway session for a pending order. */
export const initPayment = async (
  orderId: unknown,
  actor: AuthUser,
  webOrigin?: string,
) => {
  const order = await orderCollection.findOne({ _id: toObjectId(orderId, "order id") });
  if (!order) throw new AppError(404, "Order not found.");
  if (order.buyerEmail !== actor.email) {
    throw new AppError(403, "You can only pay for your own orders.");
  }
  if (order.status !== "pending" || order.paymentStatus !== "unpaid") {
    throw new AppError(400, "This order is not waiting for payment.");
  }

  if (!hasSslCredentials) {
    throw new AppError(
      503,
      "SSLCommerz is not configured. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD.",
    );
  }

  // SSLCommerz rejects a tran_id that was already used for an earlier session.
  // Every "Pay now" attempt therefore gets a fresh id, stored on the order so
  // the callback can still find it.
  const tranId = `KH-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  await orderCollection.updateOne(
    { _id: order._id },
    { $set: { tranId, updatedAt: new Date() } },
  );

  const sslcz = sslClient();

  const returnOrigin = asString(webOrigin);
  const callbackQuery = returnOrigin
    ? `?webOrigin=${encodeURIComponent(returnOrigin)}`
    : "";
  const callbackUrl = (path: string) =>
    `${CALLBACK_BASE_URL}/api/v1/payments/callback/${path}${callbackQuery}`;

  const data = {
    total_amount: Number(order.totalAmount.toFixed(2)),
    currency: PAYMENT_CURRENCY,
    tran_id: tranId,
    success_url: callbackUrl("success"),
    fail_url: callbackUrl("fail"),
    cancel_url: callbackUrl("cancel"),
    ipn_url: `${CALLBACK_BASE_URL}/api/v1/payments/ipn`,
    shipping_method: "Courier",
    num_of_item: 1,
    product_name: order.batchTitle,
    product_category: order.cropName,
    // sslcommerz-lts internally forwards these two keys without underscores.
    productcategory: order.cropName,
    product_profile: "general",
    cus_name: order.buyerName,
    cus_email: order.buyerEmail,
    cus_add1: order.deliveryAddress,
    cus_add2: order.deliveryDistrict,
    cus_city: order.deliveryDistrict,
    cus_state: order.deliveryDistrict,
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    cus_phone: order.buyerPhone || "01700000000",
    cus_fax: order.buyerPhone || "01700000000",
    ship_name: order.buyerName,
    ship_add1: order.deliveryAddress,
    ship_add2: order.deliveryDistrict,
    // sslcommerz-lts internally forwards `shipcity`, not `ship_city`.
    shipcity: order.deliveryDistrict,
    ship_city: order.deliveryDistrict,
    ship_state: order.deliveryDistrict,
    ship_postcode: "1000",
    ship_country: "Bangladesh",
    value_a: String(order._id),
    value_b: order.buyerEmail,
    value_c: returnOrigin,
  };

  let result: SslResponse;
  try {
    result = (await sslcz.init(data)) as SslResponse;
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    throw new AppError(502, `Payment gateway is unreachable. Please try again.${detail}`);
  }

  const gatewayUrl = asString(result.GatewayPageURL);
  if (asString(result.status) !== "SUCCESS" || !gatewayUrl) {
    const reason = asString(result.failedreason, "Could not start the payment session.");
    throw new AppError(502, reason);
  }

  return {
    mode: "sslcommerz" as const,
    orderId: String(order._id),
    tranId,
    amount: order.totalAmount,
    gatewayUrl,
  };
};

export interface PaymentCallbackInput {
  tranId?: unknown;
  valId?: unknown;
  amount?: unknown;
  cardType?: unknown;
  bankTranId?: unknown;
  storeAmount?: unknown;
  status: PaymentStatus;
}

/** Steps 4-5 of the flow: validate, confirm the order and record the transaction. */
export const completePayment = async (input: PaymentCallbackInput) => {
  const tranId = asString(input.tranId);
  if (!tranId) throw new AppError(400, "Missing transaction id.");

  const order = await orderCollection.findOne({ tranId });
  if (!order) throw new AppError(404, "No order matches this transaction.");

  const collection = paymentsCollection(db);
  const orderId = String(order._id);

  // IPN and the browser can both report the same tran_id. One transaction must
  // produce exactly one payment record, whatever the order of the callbacks.
  const already = await collection.findOne({ tranId });
  if (already) {
    const currentOrder = (await orderCollection.findOne({ _id: order._id })) ?? order;
    return {
      order: currentOrder,
      payment: already,
      alreadyRecorded: true,
      ok: already.status === "VALID" && currentOrder.paymentStatus === "paid",
      ...(already.status === "VALID" ? {} : { reason: "Payment was not completed." }),
    };
  }

  /** Persist failed/cancelled outcomes so "My orders" never stays pending. */
  const recordUnsuccessful = async (
    outcome: Extract<PaymentStatus, "FAILED" | "CANCELLED">,
    reason?: string,
  ) => {
    let updatedOrder = order;
    if (order.status === "pending") {
      updatedOrder =
        (await orderService.markPaymentFailed(
          orderId,
          outcome === "CANCELLED" ? "cancelled" : "failed",
        )) ?? order;
    }

    const payment: Payment = {
      orderId: order._id,
      batchId: order.batchId,
      tranId,
      valId: asString(input.valId) || null,
      bankTranId: asString(input.bankTranId) || null,
      amount: order.totalAmount,
      storeAmount: asNumber(input.storeAmount) || null,
      currency: PAYMENT_CURRENCY,
      status: outcome,
      cardType: asString(input.cardType, "SSLCommerz"),
      buyerEmail: order.buyerEmail,
      operatorEmail: order.operatorEmail,
      cropName: order.cropName,
      createdAt: new Date(),
      validatedAt: null,
    };
    await collection.insertOne(payment);

    return {
      order: updatedOrder,
      payment,
      alreadyRecorded: false,
      ok: false,
      ...(reason ? { reason } : {}),
    };
  };

  if (input.status !== "VALID") {
    return recordUnsuccessful(input.status);
  }

  const valId = asString(input.valId);
  if (!valId) {
    return recordUnsuccessful("FAILED", "Missing validation id.");
  }

  // Any validation problem must be recorded as a failed payment. Otherwise the
  // buyer sees a failed result page while the order remains pending/unpaid.
  let validation: SslResponse;
  try {
    validation = await validateWithSsl(valId);
    const validationStatus = asString(validation.status).toUpperCase();
    if (validationStatus !== "VALIDATED" && validationStatus !== "VALID") {
      throw new AppError(
        400,
        asString(validation.failedreason, "Payment could not be validated by SSLCommerz."),
      );
    }
    if (asString(validation.tran_id) !== order.tranId) {
      throw new AppError(400, "Transaction id does not match this order.");
    }
    const validatedAmount = asNumber(validation.amount);
    if (Math.abs(validatedAmount - order.totalAmount) > 0.01) {
      throw new AppError(400, "Payment amount does not match this order.");
    }
  } catch (error) {
    const reason =
      error instanceof AppError ? error.message : "Payment could not be validated by SSLCommerz.";
    return recordUnsuccessful("FAILED", reason);
  }

  if (order.status !== "pending" && order.paymentStatus !== "paid") {
    return recordUnsuccessful("FAILED", "This order is no longer waiting for payment.");
  }

  let confirmed: Awaited<ReturnType<typeof orderService.confirmPaidOrder>> | null = null;
  if (order.status === "pending") {
    confirmed = await orderService.confirmPaidOrder({
      orderId,
      tranId,
      amount: order.totalAmount,
      valId,
    });
  }

  const payment: Payment = {
    orderId: order._id,
    batchId: order.batchId,
    tranId,
    valId,
    bankTranId: asString(validation.bank_tran_id) || asString(input.bankTranId) || null,
    amount: order.totalAmount,
    storeAmount: asNumber(validation.store_amount) || asNumber(input.storeAmount) || null,
    currency: PAYMENT_CURRENCY,
    status: "VALID",
    cardType: asString(validation.card_type, asString(input.cardType, "SSLCommerz")),
    buyerEmail: order.buyerEmail,
    operatorEmail: order.operatorEmail,
    cropName: order.cropName,
    createdAt: new Date(),
    validatedAt: new Date(),
  };
  await collection.insertOne(payment);

  return {
    order: confirmed?.order ?? order,
    payment,
    alreadyRecorded: false,
    ok: confirmed?.ok ?? true,
    ...(confirmed && !confirmed.ok ? { reason: confirmed.reason } : {}),
  };
};

export interface PaymentFilters {
  status?: string;
  search?: string;
  page?: unknown;
  limit?: unknown;
}

export const listPayments = async (actor: AuthUser, filters: PaymentFilters = {}) => {
  const query: Record<string, unknown> = {};

  if (actor.role === "user") query.buyerEmail = actor.email;
  else if (actor.role === "operator") query.operatorEmail = actor.email;

  if (filters.status && PAYMENT_STATUSES.includes(filters.status as PaymentStatus)) {
    query.status = filters.status;
  }

  if (filters.search) {
    const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(escaped, "i");
    query.$or = [{ tranId: pattern }, { buyerEmail: pattern }, { cropName: pattern }];
  }

  const { page, limit, skip } = parsePagination(filters);
  const collection = paymentsCollection(db);
  const [items, total, summaryRows] = await Promise.all([
    collection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    collection.countDocuments(query),
    collection
      .aggregate<{
        totalRevenue: number;
        validCount: number;
        failedCount: number;
      }>([
        { $match: query },
        {
          $group: {
            _id: null,
            totalRevenue: {
              $sum: { $cond: [{ $eq: ["$status", "VALID"] }, "$amount", 0] },
            },
            validCount: { $sum: { $cond: [{ $eq: ["$status", "VALID"] }, 1, 0] } },
            failedCount: { $sum: { $cond: [{ $ne: ["$status", "VALID"] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
  ]);

  return {
    items,
    pagination: buildPagination(page, limit, total),
    summary: {
      totalRevenue: summaryRows[0]?.totalRevenue ?? 0,
      validCount: summaryRows[0]?.validCount ?? 0,
      failedCount: summaryRows[0]?.failedCount ?? 0,
    },
  };
};

/** Limited, unauthenticated receipt data for the public gateway result pages. */
export const getPublicReceipt = async (tranId: unknown) => {
  const value = asString(tranId);
  if (!value) throw new AppError(400, "Missing transaction id.");

  const order = await orderCollection.findOne(
    { tranId: value },
    {
      projection: {
        batchTitle: 1,
        cropName: 1,
        farmName: 1,
        quantityKg: 1,
        totalAmount: 1,
        status: 1,
        paymentStatus: 1,
        tranId: 1,
      },
    },
  );
  if (!order) throw new AppError(404, "No order matches this transaction.");
  return order;
};

/** Admin analytics from the payments collection using MongoDB aggregation. */
export const getPaymentAnalytics = async () => {
  const collection = paymentsCollection(db);

  const [byCategory, byMonth, revenue] = await Promise.all([
    collection
      .aggregate<{ category: string; revenue: number; transactions: number }>([
        { $match: { status: "VALID" } },
        {
          $lookup: {
            from: "batches",
            localField: "batchId",
            foreignField: "_id",
            as: "batch",
          },
        },
        { $unwind: "$batch" },
        {
          $group: {
            _id: "$batch.category",
            revenue: { $sum: "$amount" },
            transactions: { $sum: 1 },
          },
        },
        { $project: { _id: 0, category: "$_id", revenue: 1, transactions: 1 } },
        { $sort: { revenue: -1 } },
      ])
      .toArray(),
    collection
      .aggregate<{ month: string; revenue: number; transactions: number }>([
        { $match: { status: "VALID" } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            revenue: { $sum: "$amount" },
            transactions: { $sum: 1 },
          },
        },
        { $project: { _id: 0, month: "$_id", revenue: 1, transactions: 1 } },
        { $sort: { month: 1 } },
        { $limit: 12 },
      ])
      .toArray(),
    collection
      .aggregate<{ totalRevenue: number; validCount: number; failedCount: number }>([
        {
          $group: {
            _id: null,
            totalRevenue: {
              $sum: { $cond: [{ $eq: ["$status", "VALID"] }, "$amount", 0] },
            },
            validCount: {
              $sum: { $cond: [{ $eq: ["$status", "VALID"] }, 1, 0] },
            },
            failedCount: {
              $sum: { $cond: [{ $ne: ["$status", "VALID"] }, 1, 0] },
            },
          },
        },
      ])
      .toArray(),
  ]);

  return {
    byCategory,
    byMonth,
    totalRevenue: revenue[0]?.totalRevenue ?? 0,
    validCount: revenue[0]?.validCount ?? 0,
    failedCount: revenue[0]?.failedCount ?? 0,
  };
};

export default {
  initPayment,
  completePayment,
  listPayments,
  getPublicReceipt,
  getPaymentAnalytics,
};
