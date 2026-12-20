import { Router } from "express";
import { requireRole } from "../../middlewares/auth.ts";
import aiController from "./ai.controller.ts";

export const aiRouter = Router();

// The buyer assistant is public; the Gemini key never leaves this server.
aiRouter.post("/chat", aiController.chat);
aiRouter.post(
  "/write-description",
  requireRole("operator", "admin"),
  aiController.writeDescription,
);
aiRouter.post("/suggest-price", requireRole("operator"), aiController.suggestPrice);
