import type { Request, Response } from "express";
import asyncHandler from "../../middlewares/asyncHandler.ts";
import cropService from "./crop.service.ts";

export const getAllCrops = asyncHandler(async (req: Request, res: Response) => {
  const activeOnly = req.query.active === "true" || req.query.active === "1";
  const all = req.query.all === "true";

  // Public listing should show active crops by default.
  // Admin dashboard can request all crops with ?all=true.
  const isAdmin = req.authUser?.role === "admin";
  const crops = await cropService.loadAllCrops(all && isAdmin ? false : activeOnly || !isAdmin);

  res.status(200).json({
    success: true,
    message: "Crops fetched successfully.",
    data: crops,
  });
});

export const getCropById = asyncHandler(async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const crop = await cropService.loadCropById(id);
  if (req.authUser?.role !== "admin" && !crop.isActive) {
    res.status(404).json({ success: false, message: "Crop not found." });
    return;
  }
  res.status(200).json({
    success: true,
    message: "Crop fetched successfully.",
    data: crop,
  });
});

export const createCrop = asyncHandler(async (req: Request, res: Response) => {
  const crop = await cropService.createCrop(req.body);
  res.status(201).json({
    success: true,
    message: "Crop created successfully.",
    data: crop,
  });
});

export const updateCrop = asyncHandler(async (req: Request, res: Response) => {
  const crop = await cropService.updateCrop(String(req.params.id), req.body);
  res.status(200).json({
    success: true,
    message: "Crop updated successfully.",
    data: crop,
  });
});

export const toggleCropActive = asyncHandler(async (req: Request, res: Response) => {
  const crop = await cropService.toggleCropActive(String(req.params.id));
  res.status(200).json({
    success: true,
    message: `Crop ${crop?.isActive ? "activated" : "deactivated"} successfully.`,
    data: crop,
  });
});

export const deleteCrop = asyncHandler(async (req: Request, res: Response) => {
  const crop = await cropService.deleteCrop(String(req.params.id));
  res.status(200).json({
    success: true,
    message: "Crop deleted successfully.",
    data: crop,
  });
});

export default {
  getAllCrops,
  getCropById,
  createCrop,
  updateCrop,
  toggleCropActive,
  deleteCrop,
};
