import { Router } from "express";
import { aiRouter } from "../modules/ai/ai.routes.ts";
import { batchRouter } from "../modules/batch/batch.routes.ts";
import { cropRouter } from "../modules/crop/crop.routes.ts";
import { orderRouter } from "../modules/order/order.routes.ts";
import { paymentRouter } from "../modules/payment/payment.routes.ts";
import { userRouter } from "../modules/user/user.routes.ts";

const router = Router();

router.use("/ai", aiRouter);
router.use("/crops", cropRouter);
router.use("/batches", batchRouter);
router.use("/orders", orderRouter);
router.use("/users", userRouter);
router.use("/payments", paymentRouter);

export default router;
