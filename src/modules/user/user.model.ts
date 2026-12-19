import { db } from "../../config/db.ts";

export type UserRole = "user" | "operator" | "admin";

export interface UserDocument {
  _id: import("mongodb").ObjectId;
  name: string;
  email: string;
  emailVerified?: boolean;
  image?: string | null;
  role: UserRole;
  phone?: string;
  district?: string;
  address?: string;
  farmName?: string;
  isVerified?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export const userCollection = db.collection<UserDocument>("user");
