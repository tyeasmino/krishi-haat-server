import type { Request, Response } from "express";
import asyncHandler from "../../middlewares/asyncHandler.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import batchService from "./batch.service.ts";

function stringQuery(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function send(res: Response, status: number, message: string, data: unknown) {
  res.status(status).json({ success: true, message, data });
}

export const listBatches = asyncHandler(async (req: Request, res: Response) => {
  const isAdmin = req.authUser?.role === "admin";
  const all = req.query.all === "true";
  const status = stringQuery(req.query.status);

  const batches = await batchService.listBatches({
    status: all && isAdmin ? undefined : status ?? "open",
    district: stringQuery(req.query.district),
    crop: stringQuery(req.query.crop),
    operatorEmail: stringQuery(req.query.operatorEmail),
    includeAll: all && isAdmin,
  });

  send(res, 200, "Batches fetched successfully.", batches);
});

export const getBatchById = asyncHandler(async (req: Request, res: Response) => {
  const batch = await batchService.getBatchById(String(req.params.id));
  send(res, 200, "Batch fetched successfully.", batch);
});

export const getMyBatches = asyncHandler(async (req: Request, res: Response) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  const batches = await batchService.listMyBatches(req.authUser);
  send(res, 200, "Your batches fetched successfully.", batches);
});

export const createBatch = asyncHandler(async (req: Request, res: Response) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  const batch = await batchService.createBatch(req.body ?? {}, req.authUser);
  send(res, 201, "Batch created successfully.", batch);
});

export const updateBatch = asyncHandler(async (req: Request, res: Response) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  const batch = await batchService.updateBatch(String(req.params.id), req.body ?? {}, req.authUser);
  send(res, 200, "Batch updated successfully.", batch);
});

export const changeStatus = asyncHandler(async (req: Request, res: Response) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  const batch = await batchService.changeStatus(String(req.params.id), req.body?.status, req.authUser);
  send(res, 200, "Batch status updated successfully.", batch);
});

export const cancelBatch = asyncHandler(async (req: Request, res: Response) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  const batch = await batchService.cancelBatch(String(req.params.id), req.authUser);
  send(res, 200, "Batch cancelled. Related paid orders are now refund pending.", batch);
});

export const deleteBatch = asyncHandler(async (req: Request, res: Response) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  const result = await batchService.deleteBatch(String(req.params.id), req.authUser);
  send(res, 200, "Batch deleted.", result);
});

export default {
  listBatches,
  getBatchById,
  getMyBatches,
  createBatch,
  updateBatch,
  changeStatus,
  cancelBatch,
  deleteBatch,
};
