import type { Request, Response } from "express";
import cropService from "./crop.service.ts";

export const getAllCrops = async (req: Request, res: Response) => {
  const crops = await cropService.loadAllCrops();
  res.send({ data: crops });
};

export default {
  getAllCrops,
};
