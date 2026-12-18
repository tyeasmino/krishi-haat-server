import { Router } from "express";
import { getAllCrops } from "./crop.controller.ts";

export const cropRouter = Router();

cropRouter.get("/", getAllCrops);
