import type { Request, Response } from "express";
import asyncHandler from "../../middlewares/asyncHandler.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import userService from "./user.service.ts";

export const getMe = asyncHandler(async (req: Request, res: Response) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  const user = await userService.getUserById(req.authUser.id);
  res.status(200).json({ success: true, message: "Profile fetched successfully.", data: user });
});

export const updateMe = asyncHandler(async (req: Request, res: Response) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  const user = await userService.updateProfile(req.authUser.id, req.body ?? {});
  res.status(200).json({ success: true, message: "Profile updated successfully.", data: user });
});

export const getAllUsers = asyncHandler(async (req: Request, res: Response) => {
  const role = typeof req.query.role === "string" ? req.query.role : undefined;
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const users = await userService.listUsers({ role, search });
  res.status(200).json({ success: true, message: "Users fetched successfully.", data: users });
});

export const verifyOperator = asyncHandler(async (req: Request, res: Response) => {
  const isVerified = req.body?.isVerified !== false; // default true
  const user = await userService.verifyOperator(String(req.params.id), isVerified);
  res.status(200).json({
    success: true,
    message: isVerified ? "Operator verified successfully." : "Operator marked as unverified.",
    data: user,
  });
});

export default { getMe, updateMe, getAllUsers, verifyOperator };
