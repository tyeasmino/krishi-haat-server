import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.ts";
import { getAllUsers, getMe, updateMe, verifyOperator } from "./user.controller.ts";

export const userRouter = Router();

userRouter.get("/me", requireAuth, getMe);
userRouter.patch("/me", requireAuth, updateMe);

// Admin
userRouter.get("/", requireAuth, requireRole("admin"), getAllUsers);
userRouter.patch("/:id/verify", requireAuth, requireRole("admin"), verifyOperator);
