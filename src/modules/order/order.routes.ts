import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.ts";
import {
  cancelOrder,
  createOrder,
  getAllOrders,
  getAdminStats,
  getMyOrders,
  getMyStats,
  getOperatorStats,
  getOrderById,
} from "./order.controller.ts";

export const orderRouter = Router();

// Buyer pre-orders
orderRouter.post("/", requireAuth, requireRole("user"), createOrder);
orderRouter.get("/my", requireAuth, requireRole("user"), getMyOrders);
orderRouter.get("/my/stats", requireAuth, requireRole("user"), getMyStats);
orderRouter.patch("/:id/cancel", requireAuth, requireRole("user"), cancelOrder);

// Aggregated dashboards (MongoDB pipelines)
orderRouter.get("/operator-stats", requireAuth, requireRole("operator", "admin"), getOperatorStats);
orderRouter.get("/admin-stats", requireAuth, requireRole("admin"), getAdminStats);

// Admin monitoring
orderRouter.get("/all", requireAuth, requireRole("admin"), getAllOrders);

orderRouter.get("/:id", requireAuth, getOrderById);
