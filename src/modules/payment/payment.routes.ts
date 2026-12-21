import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.ts";
import paymentController from "./payment.controller.ts";

export const paymentRouter = Router();

// Buyer starts the gateway session for a saved pending order.
paymentRouter.post("/init", requireRole("user"), paymentController.initPayment);

// Limited receipt data for the public gateway result pages.
paymentRouter.get("/receipt", paymentController.getReceipt);

// Local SSLCommerz stand-in, only reachable when PAYMENT_MODE=demo.
paymentRouter.get("/demo/checkout", paymentController.demoCheckout);

// SSLCommerz server-to-server callbacks / browser redirects.
paymentRouter.post("/callback/success", paymentController.handleSuccess);
paymentRouter.post("/callback/fail", paymentController.handleFail);
paymentRouter.post("/callback/cancel", paymentController.handleCancel);
paymentRouter.post("/ipn", paymentController.ipn);

// History and analytics.
paymentRouter.get("/my", requireRole("user"), paymentController.listMyPayments);
paymentRouter.get("/admin/all", requireRole("admin"), paymentController.listAllPayments);
paymentRouter.get("/analytics", requireRole("admin"), paymentController.analytics);
paymentRouter.get("/", requireAuth, paymentController.listMyPayments);
