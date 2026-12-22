import { ObjectId } from "mongodb";
import { db } from "../../config/db.ts";
import type { AuthUser } from "../../middlewares/auth.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import { buildPagination, parsePagination } from "../../utils/pagination.ts";
import { cropCollection } from "../crop/crop.model.ts";
import {
  BATCH_STATUSES,
  batchCollection,
  type Batch,
  type BatchDocument,
  type BatchStatus,
} from "./batch.model.ts";

export interface BatchPayload {
  cropId?: unknown;
  title?: unknown;
  description?: unknown;
  image?: unknown;
  district?: unknown;
  harvestDate?: unknown;
  totalKg?: unknown;
  pricePerKg?: unknown;
  minOrderKg?: unknown;
  deliveryCharge?: unknown;
  status?: unknown;
}

export interface BatchFilters {
  status?: string;
  district?: string;
  crop?: string;
  category?: string;
  search?: string;
  sort?: string;
  operatorEmail?: string;
  includeAll?: boolean;
  page?: unknown;
  limit?: unknown;
}

const ordersCollection = db.collection("orders");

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

function asNumber(
  value: unknown,
  field: string,
  options: { min?: number; integer?: boolean } = {},
) {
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

function parseDate(value: unknown, field: string) {
  const raw = asString(value, field);
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) throw new AppError(400, `${field} is invalid.`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date < today) throw new AppError(400, `${field} must be today or in the future.`);
  return date;
}

function toObjectId(id: unknown, label = "Batch") {
  const value = asString(id, label);
  if (!ObjectId.isValid(value)) throw new AppError(400, `Invalid ${label.toLowerCase()} id.`);
  return new ObjectId(value);
}

function parseStatus(value: unknown) {
  const status = asString(value, "Status");
  if (!BATCH_STATUSES.includes(status as BatchStatus)) {
    throw new AppError(400, "Invalid batch status.");
  }
  return status as BatchStatus;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function loadActiveCrop(cropId: unknown) {
  const _id = toObjectId(cropId, "Crop");
  const crop = await cropCollection.findOne({ _id });
  if (!crop) throw new AppError(404, "Crop not found.");
  if (!crop.isActive) throw new AppError(400, "This crop is inactive and cannot be used for new batches.");
  return crop;
}

function assertOperatorOwner(batch: BatchDocument, actor: AuthUser) {
  if (actor.role !== "admin" && batch.operatorEmail !== actor.email) {
    throw new AppError(403, "You can only manage your own batches.");
  }
}

async function syncOrdersForStatus(batchId: ObjectId, status: BatchStatus) {
  const now = new Date();

  if (status === "dispatched") {
    await ordersCollection.updateMany(
      { batchId, status: "confirmed" },
      { $set: { status: "dispatched", updatedAt: now } },
    );
  } else if (status === "delivered") {
    await ordersCollection.updateMany(
      { batchId, status: { $in: ["confirmed", "dispatched"] } },
      { $set: { status: "delivered", updatedAt: now } },
    );
  } else if (status === "cancelled") {
    await ordersCollection.updateMany(
      { batchId, status: { $in: ["confirmed", "dispatched", "delivered"] } },
      { $set: { status: "cancelled", paymentStatus: "refund_pending", updatedAt: now } },
    );
  }
}

const listBatches = async (filters: BatchFilters) => {
  const query: Record<string, unknown> = {};

  if (filters.status) {
    query.status = filters.status;
  } else if (!filters.includeAll) {
    query.status = "open";
  }


  if (filters.district) {
    query.district = { $regex: `^${escapeRegex(filters.district)}$`, $options: "i" };
  }

  if (filters.crop) {
    if (ObjectId.isValid(filters.crop)) {
      query.cropId = new ObjectId(filters.crop);
    } else {
      query.cropName = { $regex: escapeRegex(filters.crop), $options: "i" };
    }
  }

  if (filters.category) {
    query.category = { $regex: `^${escapeRegex(filters.category)}$`, $options: "i" };
  }

  const search = filters.search?.trim();
  if (search) {
    query.$or = ["title", "description", "cropName", "category", "district", "farmName"].map(
      (field) => ({ [field]: { $regex: escapeRegex(search), $options: "i" } }),
    );
  }

  if (filters.operatorEmail) query.operatorEmail = filters.operatorEmail;

  const sortSpec: Record<string, Record<string, 1 | -1>> = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    price_asc: { pricePerKg: 1 },
    price_desc: { pricePerKg: -1 },
    harvest_soon: { harvestDate: 1 },
  };
  const sort = sortSpec[filters.sort ?? "newest"] ?? sortSpec.newest;

  const { page, limit, skip } = parsePagination(filters);
  const [items, total] = await Promise.all([
    batchCollection.find(query).sort(sort).skip(skip).limit(limit).toArray(),
    batchCollection.countDocuments(query),
  ]);

  return { items, pagination: buildPagination(page, limit, total) };
};

const getBatchById = async (id: string) => {
  const batch = await batchCollection.findOne({ _id: toObjectId(id) });
  if (!batch) throw new AppError(404, "Batch not found.");
  return batch;
};

const listMyBatches = async (actor: AuthUser, filters: BatchFilters = {}) => {
  if (actor.role !== "operator" && actor.role !== "admin") {
    throw new AppError(403, "Only operators can view this resource.");
  }
  const query: Record<string, unknown> = { operatorEmail: actor.email };
  const search = filters.search?.trim();
  if (search) {
    query.$or = ["title", "cropName", "district", "status"].map((field) => ({
      [field]: { $regex: escapeRegex(search), $options: "i" },
    }));
  }

  const { page, limit, skip } = parsePagination(filters);
  const [items, total] = await Promise.all([
    batchCollection.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    batchCollection.countDocuments(query),
  ]);

  return { items, pagination: buildPagination(page, limit, total) };
};

const createBatch = async (payload: BatchPayload, actor: AuthUser) => {
  if (actor.role !== "operator") throw new AppError(403, "Only operators can create batches.");
  if (!actor.isVerified) {
    throw new AppError(403, "Your operator account is waiting for admin verification.");
  }

  const crop = await loadActiveCrop(payload.cropId);
  const title = asString(payload.title, "Title");
  const description = asString(payload.description, "Description");
  const image = asString(payload.image, "Image", false) ?? crop.image;
  const district = asString(payload.district, "District", false) ?? actor.district;
  if (!district) throw new AppError(400, "District is required.");

  const harvestDate = parseDate(payload.harvestDate, "Harvest date");
  const totalKg = asNumber(payload.totalKg, "Total kg", { min: 1, integer: true });
  const pricePerKg = asNumber(payload.pricePerKg, "Price per kg", { min: 1 });
  const minOrderKg = asNumber(payload.minOrderKg, "Minimum order (kg)", { min: 1, integer: true });
  const deliveryCharge = asNumber(payload.deliveryCharge, "Delivery charge", { min: 0 });

  if (minOrderKg > totalKg) {
    throw new AppError(400, "Minimum order cannot be greater than total kg.");
  }

  const operatorId = ObjectId.isValid(actor.id) ? new ObjectId(actor.id) : undefined;

  const doc: Batch = {
    cropId: crop._id,
    cropName: crop.name,
    category: crop.category,
    title,
    description,
    image,
    district,
    harvestDate,
    totalKg,
    availableKg: totalKg,
    pricePerKg,
    minOrderKg,
    deliveryCharge,
    status: "open",
    operatorId,
    operatorName: actor.name,
    operatorEmail: actor.email,
    farmName: actor.farmName ?? "",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const result = await batchCollection.insertOne(doc);
  return batchCollection.findOne({ _id: result.insertedId });
};

const updateBatch = async (id: string, payload: BatchPayload, actor: AuthUser) => {
  const _id = toObjectId(id);
  const existing = await batchCollection.findOne({ _id });
  if (!existing) throw new AppError(404, "Batch not found.");
  assertOperatorOwner(existing, actor);

  if (existing.status !== "open") {
    throw new AppError(400, "Only open batches can be edited.");
  }

  const update: Partial<Batch> = { updatedAt: new Date() };
  let nextTotalKg = existing.totalKg;
  let nextMinOrderKg = existing.minOrderKg;

  if (payload.cropId !== undefined) {
    const crop = await loadActiveCrop(payload.cropId);
    update.cropId = crop._id;
    update.cropName = crop.name;
    update.category = crop.category;
    if (payload.image === undefined) update.image = crop.image;
  }
  if (payload.title !== undefined) update.title = asString(payload.title, "Title");
  if (payload.description !== undefined) update.description = asString(payload.description, "Description");
  if (payload.image !== undefined) update.image = asString(payload.image, "Image");
  if (payload.district !== undefined) update.district = asString(payload.district, "District");
  if (payload.harvestDate !== undefined) update.harvestDate = parseDate(payload.harvestDate, "Harvest date");

  if (payload.totalKg !== undefined) {
    nextTotalKg = asNumber(payload.totalKg, "Total kg", { min: 1, integer: true });
    const booked = Math.max(0, existing.totalKg - existing.availableKg);
    if (nextTotalKg < booked) {
      throw new AppError(400, `Total kg cannot be lower than the ${booked} kg already sold.`);
    }
    update.totalKg = nextTotalKg;
    update.availableKg = nextTotalKg - booked;
  }
  if (payload.pricePerKg !== undefined) {
    update.pricePerKg = asNumber(payload.pricePerKg, "Price per kg", { min: 1 });
  }
  if (payload.minOrderKg !== undefined) {
    nextMinOrderKg = asNumber(payload.minOrderKg, "Minimum order (kg)", { min: 1, integer: true });
    update.minOrderKg = nextMinOrderKg;
  }
  if (payload.deliveryCharge !== undefined) {
    update.deliveryCharge = asNumber(payload.deliveryCharge, "Delivery charge", { min: 0 });
  }

  if (nextMinOrderKg > nextTotalKg) {
    throw new AppError(400, "Minimum order cannot be greater than total kg.");
  }
  if (update.availableKg !== undefined && update.availableKg < nextMinOrderKg && update.availableKg !== 0) {
    throw new AppError(400, "Available kg cannot be less than the minimum order.");
  }

  await batchCollection.updateOne({ _id }, { $set: update });
  return batchCollection.findOne({ _id });
};

const changeStatus = async (id: string, nextStatus: unknown, actor: AuthUser) => {
  const _id = toObjectId(id);
  const batch = await batchCollection.findOne({ _id });
  if (!batch) throw new AppError(404, "Batch not found.");
  assertOperatorOwner(batch, actor);

  const status = parseStatus(nextStatus);
  const allowed: Record<BatchStatus, BatchStatus[]> = {
    open: ["dispatched", "cancelled"],
    dispatched: ["delivered"],
    delivered: [],
    cancelled: [],
  };

  if (!allowed[batch.status].includes(status)) {
    throw new AppError(400, `Cannot change batch status from ${batch.status} to ${status}.`);
  }

  await batchCollection.updateOne({ _id }, { $set: { status, updatedAt: new Date() } });
  await syncOrdersForStatus(_id, status);
  return batchCollection.findOne({ _id });
};

const cancelBatch = async (id: string, actor: AuthUser) => changeStatus(id, "cancelled", actor);

const deleteBatch = async (id: string, actor: AuthUser) => {
  const _id = toObjectId(id);
  const batch = await batchCollection.findOne({ _id });
  if (!batch) throw new AppError(404, "Batch not found.");
  assertOperatorOwner(batch, actor);

  const paidOrders = await ordersCollection.countDocuments({
    batchId: _id,
    status: { $in: ["confirmed", "dispatched", "delivered"] },
  });
  if (paidOrders > 0) {
    throw new AppError(400, "This batch has confirmed orders and cannot be deleted.");
  }

  await batchCollection.deleteOne({ _id });
  return { _id: id };
};

export default {
  listBatches,
  getBatchById,
  listMyBatches,
  createBatch,
  updateBatch,
  changeStatus,
  cancelBatch,
  deleteBatch,
};
