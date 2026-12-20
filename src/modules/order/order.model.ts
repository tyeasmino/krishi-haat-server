import type { ObjectId } from "mongodb";
import { db } from "../../config/db.ts";

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "dispatched",
  "delivered",
  "failed",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_PAYMENT_STATUSES = ["unpaid", "paid", "refund_pending"] as const;
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number];

export interface Order {
  batchId: ObjectId;
  batchTitle: string;
  cropName: string;
  image: string;
  harvestDate: Date;
  operatorEmail: string;
  farmName: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  deliveryAddress: string;
  deliveryDistrict: string;
  quantityKg: number;
  pricePerKg: number;
  deliveryCharge: number;
  totalAmount: number;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  tranId: string;
  valId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderDocument extends Order {
  _id: ObjectId;
}

export const orderCollection = db.collection<Order>("orders");

export default orderCollection;
