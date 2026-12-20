import type { ObjectId } from "mongodb";
import { db } from "../../config/db.ts";

export const BATCH_STATUSES = ["open", "dispatched", "delivered", "cancelled"] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export interface Batch {
  cropId: ObjectId;
  cropName: string;
  category: string;
  title: string;
  description: string;
  image: string;
  district: string;
  harvestDate: Date;
  totalKg: number;
  availableKg: number;
  pricePerKg: number;
  minOrderKg: number;
  deliveryCharge: number;
  status: BatchStatus;
  operatorId?: ObjectId;
  operatorName: string;
  operatorEmail: string;
  farmName: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BatchDocument extends Batch {
  _id: ObjectId;
}

export const batchCollection = db.collection<Batch>("batches");

export default batchCollection;
