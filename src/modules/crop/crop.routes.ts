import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.ts";
import {
  createCrop,
  deleteCrop,
  getAllCrops,
  getCropById,
  toggleCropActive,
  updateCrop,
} from "./crop.controller.ts";

export const cropRouter = Router();

// Public (active crops). Admin can pass ?all=true to see inactive too.
cropRouter.get("/", getAllCrops);
cropRouter.get("/:id", getCropById);

// Admin only
cropRouter.post("/", requireAuth, requireRole("admin"), createCrop);
cropRouter.patch("/:id", requireAuth, requireRole("admin"), updateCrop);
cropRouter.patch("/:id/toggle-active", requireAuth, requireRole("admin"), toggleCropActive);
cropRouter.delete("/:id", requireAuth, requireRole("admin"), deleteCrop);
