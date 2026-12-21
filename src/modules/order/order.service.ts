import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import { db } from "../../config/db.ts";
import type { AuthUser } from "../../middlewares/auth.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import { buildPagination, parsePagination } from "../../utils/pagination.ts";
import { batchCollection } from "../batch/batch.model.ts";
import { orderCollection, type Order, type OrderDocument } from "./order.model.ts";

export interface OrderPayload {
  batchId?: unknown;
  buyerPhone?: unknown;
  deliveryDistrict?: unknown;
  deliveryAddress?: unknown;
  quantityKg?: unknown;
}

export interface ConfirmPaymentInput {
  orderId: string;
  tranId?: string;
  amount?: number;
  valId?: string;
  cardType?: string;
}

export interface OrderFilters {
  status?: string;
  buyerEmail?: string;
  operatorEmail?: string;
  search?: string;
  page?: unknown;
  limit?: unknown;
}

function asString(value: unknown, field: string): string;
function asString(value: unknown, field: string, required: true): string;
function asString(value: unknown, field: string, required: false): string | undefined;
function asString(value: unknown, field: string, required = true): string | undefined {
  if (typeof value !== "string" || !value.trim()) {
    if (!required) return undefined;
    throw new AppError(400, `${field} is required.`);
  }
  return value.trim();
}

function asNumber(value: unknown, field: string, options: { min?: number; integer?: boolean } = {}) {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) throw new AppError(400, `${field} must be a number.`);
  if (options.min !== undefined && num < options.min) {
    throw new AppError(400, `${field} must be at least ${options.min}.`);
  }
  if (options.integer && !Number.isInteger(num)) {
    throw new AppError(400, `${field} must be a whole number.`);
  }
  return num;
}

function toObjectId(id: unknown, label = "Order") {
  const value = asString(id, label);
  if (!ObjectId.isValid(value)) throw new AppError(400, `Invalid ${label.toLowerCase()} id.`);
  return new ObjectId(value);
}

function harvestHasPassed(date: Date) {
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return date.getTime() < endOfToday.getTime();
}

function assertBuyer(actor: AuthUser) {
  if (actor.role !== "user") throw new AppError(403, "Only buyers can place orders.");
}

function assertOrderOwner(order: OrderDocument, actor: AuthUser) {
  if (actor.role === "admin") return;
  if (actor.role === "user" && order.buyerEmail === actor.email) return;
  if (actor.role === "operator" && order.operatorEmail === actor.email) return;
  throw new AppError(403, "You do not have access to this order.");
}

interface CountAgg {
  _id: ObjectId | null;
  totalOrders: number;
  activeOrders: number;
  totalKgPurchased: number;
  totalSpent: number;
}

interface BatchStatsAgg {
  _id: ObjectId | null;
  totalBatches: number;
  openBatches: number;
}

interface RevenueAgg {
  _id: ObjectId | null;
  totalKgSold: number;
  totalRevenue: number;
}

interface BatchOrderSummaryAgg {
  _id: ObjectId | null;
  totalOrders: number;
  totalKgSold: number;
  revenue: number;
}

interface AdminRevenueAgg extends RevenueAgg {
  totalOrders: number;
}

interface OperatorAgg {
  _id: ObjectId | null;
  totalOperators: number;
  pendingVerification: number;
}

interface GroupCountAgg {
  _id: string;
  count: number;
}

interface MonthRevenueAgg {
  _id: string;
  revenue: number;
  orders: number;
}

interface TopBatchAgg {
  _id: ObjectId;
  title: string;
  image: string;
  revenue: number;
  kgSold: number;
  orders: number;
}

const listMyOrders = async (actor: AuthUser, filters: OrderFilters = {}) => {
  assertBuyer(actor);
  const query: Record<string, unknown> = { buyerEmail: actor.email };
  if (filters.status) query.status = filters.status;

  const { page, limit, skip } = parsePagination(filters);
  const [items, total] = await Promise.all([
    orderCollection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    orderCollection.countDocuments(query),
  ]);
  return { items, pagination: buildPagination(page, limit, total) };
};

const listAllOrders = async (filters: OrderFilters) => {
  const query: Record<string, unknown> = {};
  if (filters.status) query.status = filters.status;
  if (filters.buyerEmail) query.buyerEmail = filters.buyerEmail;
  if (filters.operatorEmail) query.operatorEmail = filters.operatorEmail;
  if (filters.search) {
    const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(escaped, "i");
    query.$or = [{ batchTitle: pattern }, { buyerEmail: pattern }, { tranId: pattern }];
  }

  const { page, limit, skip } = parsePagination(filters);
  const [items, total] = await Promise.all([
    orderCollection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    orderCollection.countDocuments(query),
  ]);
  return { items, pagination: buildPagination(page, limit, total) };
};

const getOrderById = async (id: string, actor: AuthUser) => {
  const order = await orderCollection.findOne({ _id: toObjectId(id) });
  if (!order) throw new AppError(404, "Order not found.");
  assertOrderOwner(order, actor);
  return order;
};

const listBatchOrders = async (batchId: string, actor: AuthUser, filters: OrderFilters = {}) => {
  const _id = toObjectId(batchId, "Batch");
  const batch = await batchCollection.findOne({ _id });
  if (!batch) throw new AppError(404, "Batch not found.");
  if (actor.role === "operator" && batch.operatorEmail !== actor.email) {
    throw new AppError(403, "You can only view orders for your own batches.");
  }
  if (actor.role !== "operator" && actor.role !== "admin") {
    throw new AppError(403, "Only operators and admins can view batch orders.");
  }

  const query: Record<string, unknown> = { batchId: _id };
  if (filters.status) query.status = filters.status;
  const { page, limit, skip } = parsePagination(filters);
  const [items, total] = await Promise.all([
    orderCollection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    orderCollection.countDocuments(query),
  ]);
  return { items, pagination: buildPagination(page, limit, total) };
};

const getBatchOrderSummary = async (batchId: string, actor: AuthUser) => {
  const _id = toObjectId(batchId, "Batch");
  const batch = await batchCollection.findOne({ _id });
  if (!batch) throw new AppError(404, "Batch not found.");
  if (actor.role === "operator" && batch.operatorEmail !== actor.email) {
    throw new AppError(403, "You can only view orders for your own batches.");
  }
  if (actor.role !== "operator" && actor.role !== "admin") {
    throw new AppError(403, "Only operators and admins can view batch orders.");
  }

  const [agg] = await orderCollection
    .aggregate<BatchOrderSummaryAgg>([
      { $match: { batchId: _id } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalKgSold: {
            $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$quantityKg", 0] },
          },
          revenue: {
            $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0] },
          },
        },
      },
    ])
    .toArray();

  return {
    totalOrders: agg?.totalOrders ?? 0,
    totalKgSold: agg?.totalKgSold ?? 0,
    kgLeft: batch.availableKg,
    revenue: agg?.revenue ?? 0,
  };
};

const createOrder = async (payload: OrderPayload, actor: AuthUser) => {
  assertBuyer(actor);

  const batchId = toObjectId(payload.batchId, "Batch");
  const batch = await batchCollection.findOne({ _id: batchId });
  if (!batch) throw new AppError(404, "Batch not found.");
  if (batch.status !== "open") throw new AppError(400, "This batch is not open for pre-orders.");
  if (harvestHasPassed(batch.harvestDate)) {
    throw new AppError(400, "Pre-orders are closed because the harvest date has passed.");
  }

  const quantityKg = asNumber(payload.quantityKg, "Quantity", { min: 1, integer: true });
  if (quantityKg < batch.minOrderKg) {
    throw new AppError(400, `Minimum order is ${batch.minOrderKg} kg.`);
  }
  if (quantityKg > batch.availableKg) {
    throw new AppError(400, `Only ${batch.availableKg} kg is available.`);
  }

  const buyerPhone = asString(payload.buyerPhone, "Phone");
  const deliveryDistrict = asString(payload.deliveryDistrict, "Delivery district");
  const deliveryAddress = asString(payload.deliveryAddress, "Delivery address");

  const totalAmount = quantityKg * batch.pricePerKg + batch.deliveryCharge;
  const now = new Date();

  const doc: Order = {
    batchId,
    batchTitle: batch.title,
    cropName: batch.cropName,
    image: batch.image,
    harvestDate: batch.harvestDate,
    operatorEmail: batch.operatorEmail,
    farmName: batch.farmName,
    buyerName: actor.name,
    buyerEmail: actor.email,
    buyerPhone,
    deliveryAddress,
    deliveryDistrict,
    quantityKg,
    pricePerKg: batch.pricePerKg,
    deliveryCharge: batch.deliveryCharge,
    totalAmount,
    status: "pending",
    paymentStatus: "unpaid",
    tranId: `KH-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`,
    valId: null,
    createdAt: now,
    updatedAt: now,
  };

  const result = await orderCollection.insertOne(doc);
  return orderCollection.findOne({ _id: result.insertedId });
};

const cancelOrder = async (id: string, actor: AuthUser) => {
  assertBuyer(actor);
  const order = await orderCollection.findOne({ _id: toObjectId(id) });
  if (!order) throw new AppError(404, "Order not found.");
  if (order.buyerEmail !== actor.email) throw new AppError(403, "You can only cancel your own orders.");
  if (order.status !== "pending") throw new AppError(400, "Only pending unpaid orders can be cancelled.");
  if (order.paymentStatus !== "unpaid") {
    throw new AppError(400, "Paid orders cannot be cancelled here. Contact support for a refund.");
  }

  await orderCollection.updateOne(
    { _id: order._id },
    { $set: { status: "cancelled", updatedAt: new Date() } },
  );
  return orderCollection.findOne({ _id: order._id });
};

/**
 * Payment module will call this after SSLCommerz validation.
 * Not exposed as a public route on purpose: only validated payments may confirm.
 */
const confirmPaidOrder = async (input: ConfirmPaymentInput) => {
  const order = await orderCollection.findOne({ _id: toObjectId(input.orderId) });
  if (!order) throw new AppError(404, "Order not found.");
  if (order.status !== "pending") throw new AppError(400, "Order is no longer pending.");
  if (input.tranId && input.tranId !== order.tranId) {
    throw new AppError(400, "Transaction id does not match this order.");
  }
  if (input.amount !== undefined && Math.abs(input.amount - order.totalAmount) > 0.01) {
    throw new AppError(400, "Payment amount does not match this order.");
  }

  // Atomic conditional decrement prevents overselling when two payments confirm together.
  const updatedBatch = await batchCollection.findOneAndUpdate(
    {
      _id: order.batchId,
      status: "open",
      availableKg: { $gte: order.quantityKg },
    },
    { $inc: { availableKg: -order.quantityKg } },
    { returnDocument: "after" },
  );

  if (!updatedBatch) {
    await orderCollection.updateOne(
      { _id: order._id },
      { $set: { status: "cancelled", paymentStatus: "refund_pending", updatedAt: new Date() } },
    );
    return {
      ok: false as const,
      reason: "sold_out" as const,
      order: await orderCollection.findOne({ _id: order._id }),
    };
  }

  await orderCollection.updateOne(
    { _id: order._id },
    {
      $set: {
        status: "confirmed",
        paymentStatus: "paid",
        valId: input.valId ?? null,
        updatedAt: new Date(),
      },
    },
  );

  return {
    ok: true as const,
    order: await orderCollection.findOne({ _id: order._id }),
    batch: updatedBatch,
  };
};

/** Payment module will call this for FAILED / CANCELLED callbacks. */
const markPaymentFailed = async (
  orderId: string,
  outcome: "failed" | "cancelled" = "failed",
) => {
  const _id = toObjectId(orderId);
  const order = await orderCollection.findOne({ _id });
  if (!order) throw new AppError(404, "Order not found.");

  const status = outcome === "cancelled" ? "cancelled" : "failed";
  await orderCollection.updateOne(
    { _id },
    { $set: { status, paymentStatus: "unpaid", updatedAt: new Date() } },
  );
  return orderCollection.findOne({ _id });
};

const getMyStats = async (actor: AuthUser) => {
  assertBuyer(actor);
  const [summaryAgg, statusAgg, monthlyAgg] = await Promise.all([
    orderCollection
      .aggregate<CountAgg>([
        { $match: { buyerEmail: actor.email } },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            activeOrders: {
              $sum: { $cond: [{ $in: ["$status", ["confirmed", "dispatched"]] }, 1, 0] },
            },
            totalKgPurchased: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$quantityKg", 0] },
            },
            totalSpent: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0] },
            },
          },
        },
      ])
      .toArray(),
    orderCollection
      .aggregate<GroupCountAgg>([
        { $match: { buyerEmail: actor.email } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    orderCollection
      .aggregate<MonthRevenueAgg>([
        { $match: { buyerEmail: actor.email, paymentStatus: "paid" } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            revenue: { $sum: "$totalAmount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 12 },
      ])
      .toArray(),
  ]);

  return {
    totalOrders: summaryAgg[0]?.totalOrders ?? 0,
    activeOrders: summaryAgg[0]?.activeOrders ?? 0,
    totalKgPurchased: summaryAgg[0]?.totalKgPurchased ?? 0,
    totalSpent: summaryAgg[0]?.totalSpent ?? 0,
    statusBreakdown: statusAgg.map((row) => ({ status: row._id, count: row.count })),
    monthlySpend: monthlyAgg.map((row) => ({
      month: row._id,
      revenue: row.revenue,
      orders: row.orders,
    })),
  };
};

const getOperatorStats = async (actor: AuthUser) => {
  if (actor.role !== "operator") throw new AppError(403, "Only operators can view these stats.");

  const [batchAgg, batchStatusAgg, orderAgg, monthlyAgg, topBatches] = await Promise.all([
    batchCollection
      .aggregate<BatchStatsAgg>([
        { $match: { operatorEmail: actor.email } },
        {
          $group: {
            _id: null,
            totalBatches: { $sum: 1 },
            openBatches: { $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
    batchCollection
      .aggregate<GroupCountAgg>([
        { $match: { operatorEmail: actor.email } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    orderCollection
      .aggregate<RevenueAgg>([
        {
          $match: {
            operatorEmail: actor.email,
            paymentStatus: "paid",
            status: { $in: ["confirmed", "dispatched", "delivered"] },
          },
        },
        {
          $group: {
            _id: null,
            totalKgSold: { $sum: "$quantityKg" },
            totalRevenue: { $sum: "$totalAmount" },
          },
        },
      ])
      .toArray(),
    orderCollection
      .aggregate<MonthRevenueAgg>([
        {
          $match: {
            operatorEmail: actor.email,
            paymentStatus: "paid",
            status: { $in: ["confirmed", "dispatched", "delivered"] },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            revenue: { $sum: "$totalAmount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 12 },
      ])
      .toArray(),
    orderCollection
      .aggregate<TopBatchAgg>([
        {
          $match: {
            operatorEmail: actor.email,
            paymentStatus: "paid",
            status: { $in: ["confirmed", "dispatched", "delivered"] },
          },
        },
        {
          $group: {
            _id: "$batchId",
            title: { $first: "$batchTitle" },
            image: { $first: "$image" },
            revenue: { $sum: "$totalAmount" },
            kgSold: { $sum: "$quantityKg" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { revenue: -1 } },
        { $limit: 4 },
      ])
      .toArray(),
  ]);

  return {
    totalBatches: batchAgg[0]?.totalBatches ?? 0,
    openBatches: batchAgg[0]?.openBatches ?? 0,
    totalKgSold: orderAgg[0]?.totalKgSold ?? 0,
    totalRevenue: orderAgg[0]?.totalRevenue ?? 0,
    batchesByStatus: batchStatusAgg.map((row) => ({ status: row._id, count: row.count })),
    monthlyRevenue: monthlyAgg.map((row) => ({
      month: row._id,
      revenue: row.revenue,
      orders: row.orders,
    })),
    topBatches: topBatches.map((row) => ({
      id: String(row._id),
      title: row.title,
      image: row.image,
      revenue: row.revenue,
      kgSold: row.kgSold,
      orders: row.orders,
    })),
  };
};

const getAdminOrderStats = async () => {
  const usersCollection = db.collection("user");

  const [orderAgg, orderStatusAgg, monthlyAgg, categoryAgg, operatorAgg, roleAgg] =
    await Promise.all([
      orderCollection
        .aggregate<AdminRevenueAgg>([
          {
            $match: {
              paymentStatus: "paid",
              status: { $in: ["confirmed", "dispatched", "delivered"] },
            },
          },
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              totalKgSold: { $sum: "$quantityKg" },
              totalRevenue: { $sum: "$totalAmount" },
            },
          },
        ])
        .toArray(),
      orderCollection
        .aggregate<GroupCountAgg>([{ $group: { _id: "$status", count: { $sum: 1 } } }])
        .toArray(),
      orderCollection
        .aggregate<MonthRevenueAgg>([
          { $match: { paymentStatus: "paid" } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
              revenue: { $sum: "$totalAmount" },
              orders: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ])
        .toArray(),
      batchCollection
        .aggregate<GroupCountAgg>([{ $group: { _id: "$category", count: { $sum: 1 } } }])
        .toArray(),
      usersCollection
        .aggregate<OperatorAgg>([
          { $match: { role: "operator" } },
          {
            $group: {
              _id: null,
              totalOperators: { $sum: 1 },
              pendingVerification: {
                $sum: { $cond: [{ $eq: ["$isVerified", false] }, 1, 0] },
              },
            },
          },
        ])
        .toArray(),
      usersCollection
        .aggregate<GroupCountAgg>([{ $group: { _id: "$role", count: { $sum: 1 } } }])
        .toArray(),
    ]);

  const [totalUsers, totalBatches] = await Promise.all([
    usersCollection.countDocuments(),
    batchCollection.countDocuments(),
  ]);

  return {
    totalUsers,
    totalOperators: operatorAgg[0]?.totalOperators ?? 0,
    pendingVerification: operatorAgg[0]?.pendingVerification ?? 0,
    totalBatches,
    totalOrders: orderAgg[0]?.totalOrders ?? 0,
    totalRevenue: orderAgg[0]?.totalRevenue ?? 0,
    ordersByStatus: orderStatusAgg.map((row) => ({ status: row._id, count: row.count })),
    monthlyRevenue: monthlyAgg.map((row) => ({
      month: row._id,
      revenue: row.revenue,
      orders: row.orders,
    })),
    batchesByCategory: categoryAgg.map((row) => ({ category: row._id, count: row.count })),
    usersByRole: roleAgg.map((row) => ({ role: row._id, count: row.count })),
  };
};

export default {
  createOrder,
  listMyOrders,
  listAllOrders,
  getOrderById,
  listBatchOrders,
  getBatchOrderSummary,
  cancelOrder,
  confirmPaidOrder,
  markPaymentFailed,
  getMyStats,
  getOperatorStats,
  getAdminOrderStats,
};
