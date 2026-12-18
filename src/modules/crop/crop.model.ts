import { model, Schema, type HydratedDocument, type Model } from "mongoose";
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
  // _id: ObjectId — Mongoose automatically adds this
  name: string;
  category: CropCategory;
  image: string;
  season: string;
  description: string;
  isActive: boolean;
  createdAt: Date;
}

export const cropCollection = db.collection<Crop>("crops");

// auto
export type CropDocument = HydratedDocument<Crop>;

const cropSchema = new Schema<Crop>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: [...CROP_CATEGORIES],
    },
    image: {
      type: String,
      required: true,
      trim: true,
    },
    season: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

export const Crop: Model<Crop> = model<Crop>("Crop", cropSchema);

export default Crop;
