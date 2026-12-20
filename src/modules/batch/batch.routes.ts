import { Router } from "express";
import {
  requireAuth,
  requireRole,
  requireVerifiedOperator,
} from "../../middlewares/auth.ts";
import {
  getBatchOrderSummary,
  getBatchOrders,
} from "../order/order.controller.ts";
import {
  cancelBatch,
  changeStatus,
  createBatch,
  deleteBatch,
  getBatchById,
  getMyBatches,
  listBatches,
  updateBatch,
} from "./batch.controller.ts";

export const batchRouter = Router();

// Public: only open batches by default. Admin can pass ?all=true.
batchRouter.get("/", listBatches);

// Operator workspace
batchRouter.get("/my", requireAuth, requireRole("operator", "admin"), getMyBatches);

// Buyer lists for a batch (owner operator / admin only)
batchRouter.get("/:id/orders", requireAuth, requireRole("operator", "admin"), getBatchOrders);
batchRouter.get(
  "/:id/order-summary",
  requireAuth,
  requireRole("operator", "admin"),
  getBatchOrderSummary,
);

batchRouter.get("/:id", getBatchById);

// Verified operators only
batchRouter.post("/", requireAuth, requireVerifiedOperator, createBatch);

// Owner operator (or admin) can edit / move status / delete
batchRouter.patch("/:id", requireAuth, updateBatch);
batchRouter.patch("/:id/status", requireAuth, changeStatus);
batchRouter.patch("/:id/cancel", requireAuth, cancelBatch);
batchRouter.delete("/:id", requireAuth, deleteBatch);
