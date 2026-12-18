import type { Collection, Db, ObjectId, WithId } from "mongodb";

export const PAYMENT_STATUSES = ["VALID", "FAILED", "CANCELLED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_CURRENCY = "BDT" as const;
export type PaymentCurrency = typeof PAYMENT_CURRENCY;

export interface Payment {
  _id?: ObjectId; // MongoDB auto-generate korbe

  // Order/batch reference
  orderId: ObjectId;
  batchId: ObjectId;

  // SSLCommerz identifiers
  tranId: string; // order-er tranId-er same (unique)
  valId: string | null; // SSLCommerz val_id (VALID hole thake)
  bankTranId: string | null; // SSLCommerz bank_tran_id

  // Amount
  amount: number; // BDT total_amount (server-calculated, client amount trust kora jabe na)
  storeAmount: number | null; // SSLCommerz store_amount (fee bad diye)
  currency: PaymentCurrency;

  // Status / method
  status: PaymentStatus;
  cardType: string; // e.g. "bKash", "VISA-Dutch Bangla", "NAGAD"

  // Copied for history & analytics
  buyerEmail: string;
  operatorEmail: string;
  cropName: string; // history/analytics-er jonno copy kora

  // Time
  createdAt: Date; // transaction/record time
  validatedAt: Date | null; // Validation API confirm korar time (VALID hole)
}

// DB theke read korle _id thakbei
export type PaymentDocument = WithId<Payment>;

// Collection helper (Express-e db instance pass kore use korben)
export const paymentsCollection = (db: Db): Collection<Payment> =>
  db.collection<Payment>("payments");
