import { db } from "../../config/db.ts";

export const CROP_CATEGORIES = [
  "Fruit",
  "Vegetable",
  "Rice & Grain",
  "Fish",
  "Honey & Dairy",
  "Spice",
] as const;

export type CropCategory = (typeof CROP_CATEGORIES)[number];

export interface Crop {
  name: string;
  category: CropCategory;
  image: string;
  season: string;
  description: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt?: Date;
}

export interface CropDocument extends Crop {
  _id: import("mongodb").ObjectId;
}

export const cropCollection = db.collection<Crop>("crops");
