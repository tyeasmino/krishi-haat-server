import { ObjectId } from "mongodb";
import { db } from "../../config/db.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import { CROP_CATEGORIES, cropCollection, type Crop, type CropCategory } from "./crop.model.ts";

export interface CropPayload {
  name?: unknown;
  category?: unknown;
  image?: unknown;
  season?: unknown;
  description?: unknown;
  isActive?: unknown;
}

function asString(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) {
    throw new AppError(400, `${field} is required.`);
  }
  return value.trim();
}

function asOptionalString(value: unknown) {
  return typeof value === "string" ? value.trim() : undefined;
}

function parseCategory(value: unknown): CropCategory {
  const category = asString(value, "Category");
  if (!CROP_CATEGORIES.includes(category as CropCategory)) {
    throw new AppError(400, "Invalid crop category.");
  }
  return category as CropCategory;
}

function toObjectId(id: string) {
  if (!ObjectId.isValid(id)) {
    throw new AppError(400, "Invalid crop id.");
  }
  return new ObjectId(id);
}

function normalizePayload(payload: CropPayload, partial = false) {
  const data: Partial<Crop> = {};

  if (!partial || payload.name !== undefined) data.name = asString(payload.name, "Name");
  if (!partial || payload.category !== undefined) data.category = parseCategory(payload.category);
  if (!partial || payload.image !== undefined) data.image = asString(payload.image, "Image");
  if (!partial || payload.season !== undefined) data.season = asString(payload.season, "Season");
  if (!partial || payload.description !== undefined) data.description = asString(payload.description, "Description");

  if (payload.isActive !== undefined) {
    if (typeof payload.isActive !== "boolean") {
      throw new AppError(400, "isActive must be a boolean.");
    }
    data.isActive = payload.isActive;
  } else if (!partial) {
    data.isActive = true;
  }

  return data;
}

async function ensureUniqueName(name: string, ignoreId?: string) {
  const existing = await cropCollection.findOne({ name: { $regex: `^${escapeRegex(name)}$`, $options: "i" } });
  if (existing && (!ignoreId || String(existing._id) !== ignoreId)) {
    throw new AppError(409, "A crop with this name already exists.");
  }
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const loadAllCrops = async (onlyActive = false) => {
  const filter = onlyActive ? { isActive: true } : {};
  return cropCollection.find(filter).sort({ createdAt: -1 }).toArray();
};

const loadCropById = async (id: string) => {
  const crop = await cropCollection.findOne({ _id: toObjectId(id) });
  if (!crop) throw new AppError(404, "Crop not found.");
  return crop;
};

const createCrop = async (payload: CropPayload) => {
  const data = normalizePayload(payload);
  await ensureUniqueName(data.name as string);

  const doc: Crop = {
    name: data.name as string,
    category: data.category as CropCategory,
    image: data.image as string,
    season: data.season as string,
    description: data.description as string,
    isActive: data.isActive !== false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const result = await cropCollection.insertOne(doc);
  return { _id: result.insertedId, ...doc };
};

const updateCrop = async (id: string, payload: CropPayload) => {
  const _id = toObjectId(id);
  const existing = await cropCollection.findOne({ _id });
  if (!existing) throw new AppError(404, "Crop not found.");

  const data = normalizePayload(payload, true);
  if (Object.keys(data).length === 0) throw new AppError(400, "No valid fields to update.");
  if (data.name) await ensureUniqueName(data.name, id);

  const update = { ...data, updatedAt: new Date() };
  await cropCollection.updateOne({ _id }, { $set: update });
  return cropCollection.findOne({ _id });
};

const toggleCropActive = async (id: string) => {
  const _id = toObjectId(id);
  const existing = await cropCollection.findOne({ _id });
  if (!existing) throw new AppError(404, "Crop not found.");

  const isActive = !existing.isActive;
  await cropCollection.updateOne({ _id }, { $set: { isActive, updatedAt: new Date() } });
  return cropCollection.findOne({ _id });
};

const deleteCrop = async (id: string) => {
  const _id = toObjectId(id);
  const existing = await cropCollection.findOne({ _id });
  if (!existing) throw new AppError(404, "Crop not found.");
  const usedInBatches = await db.collection("batches").countDocuments({ cropId: _id }, { limit: 1 });
  if (usedInBatches > 0) {
    throw new AppError(400, "This crop is used by a harvest batch. Make it inactive instead of deleting it.");
  }
  await cropCollection.deleteOne({ _id });
  return existing;
};

export default {
  loadAllCrops,
  loadCropById,
  createCrop,
  updateCrop,
  toggleCropActive,
  deleteCrop,
};
