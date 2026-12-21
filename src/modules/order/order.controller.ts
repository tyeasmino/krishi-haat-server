import type { Request, Response } from "express";
import asyncHandler from "../../middlewares/asyncHandler.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import orderService from "./order.service.ts";

function stringQuery(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function send(res: Response, status: number, message: string, data: unknown) {
  res.status(status).json({ success: true, message, data });
}

function sendPaginated(
  res: Response,
  status: number,
  message: string,
  result: { items: unknown[]; pagination: unknown },
) {
  res.status(status).json({
    success: true,
    message,
    data: result.items,
    pagination: result.pagination,
  });
}

function actorOf(req: Request) {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  return req.authUser;
}

export const createOrder = asyncHandler(async (req: Request, res: Response) => {
  const order = await orderService.createOrder(req.body ?? {}, actorOf(req));
  send(res, 201, "Pre-order saved. Payment step comes next.", order);
});

export const getMyOrders = asyncHandler(async (req: Request, res: Response) => {
  const result = await orderService.listMyOrders(actorOf(req), {
    status: stringQuery(req.query.status),
    page: req.query.page,
    limit: req.query.limit,
  });
  sendPaginated(res, 200, "Your orders fetched successfully.", result);
});

export const getMyStats = asyncHandler(async (req: Request, res: Response) => {
  const stats = await orderService.getMyStats(actorOf(req));
  send(res, 200, "Buyer stats fetched successfully.", stats);
});

export const getOperatorStats = asyncHandler(async (req: Request, res: Response) => {
  const stats = await orderService.getOperatorStats(actorOf(req));
  send(res, 200, "Operator stats fetched successfully.", stats);
});

export const getAdminStats = asyncHandler(async (req: Request, res: Response) => {
  const actor = actorOf(req);
  if (actor.role !== "admin") throw new AppError(403, "Only admins can view these stats.");
  const stats = await orderService.getAdminOrderStats();
  send(res, 200, "Admin stats fetched successfully.", stats);
});

export const getAllOrders = asyncHandler(async (req: Request, res: Response) => {
  const actor = actorOf(req);
  if (actor.role !== "admin") throw new AppError(403, "Only admins can view all orders.");
  const result = await orderService.listAllOrders({
    status: stringQuery(req.query.status),
    buyerEmail: stringQuery(req.query.buyerEmail),
    operatorEmail: stringQuery(req.query.operatorEmail),
    search: stringQuery(req.query.search),
    page: req.query.page,
    limit: req.query.limit,
  });
  sendPaginated(res, 200, "All orders fetched successfully.", result);
});

export const getOrderById = asyncHandler(async (req: Request, res: Response) => {
  const order = await orderService.getOrderById(String(req.params.id), actorOf(req));
  send(res, 200, "Order fetched successfully.", order);
});

export const cancelOrder = asyncHandler(async (req: Request, res: Response) => {
  const order = await orderService.cancelOrder(String(req.params.id), actorOf(req));
  send(res, 200, "Order cancelled.", order);
});

export const getBatchOrders = asyncHandler(async (req: Request, res: Response) => {
  const result = await orderService.listBatchOrders(String(req.params.id), actorOf(req), {
    status: stringQuery(req.query.status),
    page: req.query.page,
    limit: req.query.limit,
  });
  sendPaginated(res, 200, "Batch orders fetched successfully.", result);
});

export const getBatchOrderSummary = asyncHandler(async (req: Request, res: Response) => {
  const summary = await orderService.getBatchOrderSummary(String(req.params.id), actorOf(req));
  send(res, 200, "Batch order summary fetched successfully.", summary);
});

export default {
  createOrder,
  getMyOrders,
  getMyStats,
  getOperatorStats,
  getAdminStats,
  getAllOrders,
  getOrderById,
  cancelOrder,
  getBatchOrders,
  getBatchOrderSummary,
};
