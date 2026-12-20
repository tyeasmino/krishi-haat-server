import { ObjectId } from "mongodb";
import { db } from "../../config/db.ts";
import type { AuthUser } from "../../middlewares/auth.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import { orderCollection } from "../order/order.model.ts";
import orderService from "../order/order.service.ts";
import {
  CALLBACK_BASE_URL,
  hasSslCredentials,
  PAYMENT_MODE,
  SSL_INIT_URL,
  SSL_STORE_ID,
  SSL_STORE_PASSWORD,
  SSL_VALIDATE_URL,
  WEB_URL,
} from "./payment.config.ts";
import {
  PAYMENT_CURRENCY,
  PAYMENT_STATUSES,
  paymentsCollection,
  type Payment,
  type PaymentStatus,
} from "./payment.model.ts";

type SslResponse = Record<string, unknown>;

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

async function postForm(url: string, params: URLSearchParams): Promise<SslResponse> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new AppError(502, "Payment gateway is unreachable. Please try again.");
  }
  if (!response.ok) throw new AppError(502, "Payment gateway rejected the request.");
  try {
    return (await response.json()) as SslResponse;
  } catch {
    throw new AppError(502, "Payment gateway returned an invalid response.");
  }
}

async function validateWithSsl(valId: string): Promise<SslResponse> {
  const params = new URLSearchParams({
    val_id: valId,
    store_id: SSL_STORE_ID,
    store_passwd: SSL_STORE_PASSWORD,
    format: "json",
  });

  let response: Response;
  try {
    response = await fetch(`${SSL_VALIDATE_URL}?${params.toString()}`, {
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new AppError(502, "Could not validate the payment right now.");
  }
  if (!response.ok) throw new AppError(502, "Payment validation service is unavailable.");
  try {
    return (await response.json()) as SslResponse;
  } catch {
    throw new AppError(502, "Payment validation returned an invalid response.");
  }
}

/** Step 2 of the payment flow: create a gateway session for a pending order. */
export const initPayment = async (orderId: unknown, actor: AuthUser) => {
  const order = await orderCollection.findOne({ _id: toObjectId(orderId, "order id") });
  if (!order) throw new AppError(404, "Order not found.");
  if (order.buyerEmail !== actor.email) {
    throw new AppError(403, "You can only pay for your own orders.");
  }
  if (order.status !== "pending" || order.paymentStatus !== "unpaid") {
    throw new AppError(400, "This order is not waiting for payment.");
  }

  if (PAYMENT_MODE === "demo") {
    const params = new URLSearchParams({
      orderId: String(order._id),
      tranId: order.tranId,
    });
    return {
      mode: "demo" as const,
      orderId: String(order._id),
      tranId: order.tranId,
      amount: order.totalAmount,
      gatewayUrl: `${CALLBACK_BASE_URL}/api/v1/payments/demo/checkout?${params.toString()}`,
    };
  }

  if (!hasSslCredentials) {
    throw new AppError(
      503,
      "SSLCommerz is not configured. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD, or use PAYMENT_MODE=demo for local testing.",
    );
  }

  const params = new URLSearchParams({
    store_id: SSL_STORE_ID,
    store_passwd: SSL_STORE_PASSWORD,
    total_amount: order.totalAmount.toFixed(2),
    currency: PAYMENT_CURRENCY,
    tran_id: order.tranId,
    success_url: `${CALLBACK_BASE_URL}/api/v1/payments/callback/success`,
    fail_url: `${CALLBACK_BASE_URL}/api/v1/payments/callback/fail`,
    cancel_url: `${CALLBACK_BASE_URL}/api/v1/payments/callback/cancel`,
    ipn_url: `${CALLBACK_BASE_URL}/api/v1/payments/ipn`,
    cus_name: order.buyerName,
    cus_email: order.buyerEmail,
    cus_phone: order.buyerPhone || "01700000000",
    cus_add1: order.deliveryAddress,
    cus_city: order.deliveryDistrict,
    cus_country: "Bangladesh",
    cus_postcode: "1000",
    shipping_method: "YES",
    ship_name: order.buyerName,
    ship_add1: order.deliveryAddress,
    ship_city: order.deliveryDistrict,
    ship_country: "Bangladesh",
    ship_postcode: "1000",
    product_name: order.batchTitle,
    product_category: order.cropName,
    product_profile: "general",
    value_a: String(order._id),
    value_b: order.buyerEmail,
  });

  const result = await postForm(SSL_INIT_URL, params);
  const gatewayUrl = asString(result.GatewayPageURL);
  if (asString(result.status) !== "SUCCESS" || !gatewayUrl) {
    throw new AppError(502, asString(result.failedreason, "Could not start the payment session."));
  }

  return {
    mode: "sslcommerz" as const,
    orderId: String(order._id),
    tranId: order.tranId,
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
  const already = await collection.findOne({ tranId, status: input.status });
  if (already) {
    return { order, payment: already, alreadyRecorded: true, ok: input.status === "VALID" };
  }

  const orderId = String(order._id);
  let confirmed:
    | Awaited<ReturnType<typeof orderService.confirmPaidOrder>>
    | null = null;

  if (input.status === "VALID") {
    let valId = asString(input.valId);
    let cardType = asString(input.cardType, "SSLCommerz");
    let amount = asNumber(input.amount) || order.totalAmount;

    if (PAYMENT_MODE === "demo") {
      valId = valId || `DEMO-${Date.now()}`;
      cardType = cardType === "SSLCommerz" ? "Demo gateway" : cardType;
    } else {
      if (!valId) throw new AppError(400, "Missing validation id.");
      const validation = await validateWithSsl(valId);
      if (asString(validation.status) !== "VALIDATED") {
        throw new AppError(400, "Payment could not be validated.");
      }
      if (asString(validation.tran_id) !== order.tranId) {
        throw new AppError(400, "Transaction id does not match this order.");
      }
      amount = asNumber(validation.amount);
      if (Math.abs(amount - order.totalAmount) > 0.01) {
        throw new AppError(400, "Payment amount does not match this order.");
      }
      cardType = asString(validation.card_type, cardType);
    }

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
      bankTranId: asString(input.bankTranId) || null,
      amount: order.totalAmount,
      storeAmount: asNumber(input.storeAmount) || null,
      currency: PAYMENT_CURRENCY,
      status: "VALID",
      cardType,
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
      ok: confirmed?.ok ?? order.status !== "pending",
      reason: confirmed && !confirmed.ok ? confirmed.reason : undefined,
    };
  }

  if (order.status === "pending") {
    await orderService.markPaymentFailed(orderId);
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
    status: input.status,
    cardType: asString(input.cardType, "SSLCommerz"),
    buyerEmail: order.buyerEmail,
    operatorEmail: order.operatorEmail,
    cropName: order.cropName,
    createdAt: new Date(),
    validatedAt: null,
  };
  await collection.insertOne(payment);

  return {
    order: await orderCollection.findOne({ _id: order._id }),
    payment,
    alreadyRecorded: false,
    ok: false,
  };
};

export interface PaymentFilters {
  status?: string;
  search?: string;
}

export const listPayments = async (actor: AuthUser, filters: PaymentFilters = {}) => {
  const query: Record<string, unknown> = {};

  if (actor.role === "user") query.buyerEmail = actor.email;
  else if (actor.role === "operator") query.operatorEmail = actor.email;

  if (filters.status && PAYMENT_STATUSES.includes(filters.status as PaymentStatus)) {
    query.status = filters.status;
  }

  if (filters.search) {
    const pattern = new RegExp(filters.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ tranId: pattern }, { buyerEmail: pattern }, { cropName: pattern }];
  }

  return paymentsCollection(db)
    .find(query)
    .sort({ createdAt: -1 })
    .limit(300)
    .toArray();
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

export const getClientUrls = () => ({ web: WEB_URL });

export default {
  initPayment,
  completePayment,
  listPayments,
  getPaymentAnalytics,
};
