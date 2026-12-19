import { Router } from "express";
import { cropRouter } from "../modules/crop/crop.routes.ts";
import { paymentRouter } from "../modules/payment/payment.routes.ts";
import { userRouter } from "../modules/user/user.routes.ts";

const router = Router();

router.use("/crops", cropRouter);
router.use("/users", userRouter);
router.use("/payments", paymentRouter);

export default router;
