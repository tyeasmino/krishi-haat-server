import type { Request, Response } from "express";
import asyncHandler from "../../middlewares/asyncHandler.ts";
import aiService from "./ai.service.ts";

const send = (res: Response, answer: unknown) => {
  res.status(200).json({ success: true, data: answer });
};

export const chat = asyncHandler(async (req: Request, res: Response) => {
  send(res, await aiService.chat(req.body?.message, req.body?.history));
});

export const writeDescription = asyncHandler(async (req: Request, res: Response) => {
  send(res, await aiService.writeDescription(req.body ?? {}));
});

export const suggestPrice = asyncHandler(async (req: Request, res: Response) => {
  send(res, await aiService.suggestPrice(req.body ?? {}));
});

export default { chat, writeDescription, suggestPrice };
