import type { Request, Response } from "express";
import asyncHandler from "../../middlewares/asyncHandler.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import { resolveWebOrigin, WEB_URL } from "./payment.config.ts";
import paymentService from "./payment.service.ts";

const send = (res: Response, status: number, message: string, data: unknown) => {
  res.status(status).json({ success: true, message, data });
};

const actorOf = (req: Request) => {
  if (!req.authUser) throw new AppError(401, "Not authenticated.");
  return req.authUser;
};

const field = (value: unknown) =>
  typeof value === "string" ? value : Array.isArray(value) ? String(value[0] ?? "") : "";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Payment could not be completed.";

function clientRedirect(
  req: Request,
  res: Response,
  page: "success" | "fail" | "cancel",
  params: Record<string, string>,
) {
  const origin = resolveWebOrigin(
    field(req.query.webOrigin) ||
      field(req.body?.value_c) ||
      field(req.headers.origin) ||
      field(req.headers.referer),
  );
  const query = new URLSearchParams(params).toString();
  res.redirect(303, `${origin}/payment/${page}${query ? `?${query}` : ""}`);
}

export const initPayment = asyncHandler(async (req: Request, res: Response) => {
  const origin = resolveWebOrigin(
    field(req.headers.origin) || field(req.headers.referer) || WEB_URL,
  );
  const result = await paymentService.initPayment(
    req.body?.orderId,
    actorOf(req),
    origin,
  );
  send(res, 200, "Payment session created.", result);
});

export const handleSuccess = async (req: Request, res: Response) => {
  try {
    const result = await paymentService.completePayment({
      tranId: field(req.body?.tran_id ?? req.body?.tranId),
      valId: field(req.body?.val_id ?? req.body?.valId),
      amount: req.body?.amount,
      cardType: field(req.body?.card_type ?? req.body?.cardType),
      bankTranId: field(req.body?.bank_tran_id),
      storeAmount: req.body?.store_amount,
      status: "VALID",
    });
    if (!result.ok) {
      const reason = "reason" in result ? result.reason : undefined;
      if (reason === "sold_out") {
        // VALID payment arrived after another buyer took the last kg: the order
        // is cancelled with refund_pending, so show the success page with notice.
        clientRedirect(req, res, "success", {
          notice: "sold_out",
          orderId: String(result.order?._id ?? ""),
          tranId: field(req.body?.tran_id ?? req.body?.tranId),
        });
        return;
      }
      clientRedirect(req, res, "fail", {
        error:
          (typeof reason === "string" ? reason : undefined) ||
          "Payment could not be validated.",
        orderId: String(result.order?._id ?? ""),
        tranId: field(req.body?.tran_id ?? req.body?.tranId),
      });
      return;
    }

    clientRedirect(req, res, "success", {
      orderId: String(result.order?._id ?? ""),
      tranId: field(req.body?.tran_id ?? req.body?.tranId),
    });
  } catch (error) {
    clientRedirect(req, res, "fail", { error: errorMessage(error) });
  }
};

export const handleFail = async (req: Request, res: Response) => {
  try {
    const result = await paymentService.completePayment({
      tranId: field(req.body?.tran_id ?? req.body?.tranId),
      valId: field(req.body?.val_id),
      cardType: field(req.body?.card_type),
      status: "FAILED",
    });
    clientRedirect(req, res, "fail", {
      orderId: String(result.order?._id ?? ""),
      tranId: field(req.body?.tran_id ?? req.body?.tranId),
    });
  } catch (error) {
    clientRedirect(req, res, "fail", { error: errorMessage(error) });
  }
};

export const handleCancel = async (req: Request, res: Response) => {
  try {
    const result = await paymentService.completePayment({
      tranId: field(req.body?.tran_id ?? req.body?.tranId),
      valId: field(req.body?.val_id),
      cardType: field(req.body?.card_type),
      status: "CANCELLED",
    });
    clientRedirect(req, res, "cancel", {
      orderId: String(result.order?._id ?? ""),
      tranId: field(req.body?.tran_id ?? req.body?.tranId),
    });
  } catch (error) {
    clientRedirect(req, res, "cancel", { error: errorMessage(error) });
  }
};

export const ipn = asyncHandler(async (req: Request, res: Response) => {
  const rawStatus = field(req.body?.status).toUpperCase();
  const status =
    rawStatus === "FAILED" || rawStatus === "CANCELLED"
      ? rawStatus
      : "VALID";

  const result = await paymentService.completePayment({
    tranId: field(req.body?.tran_id),
    valId: field(req.body?.val_id),
    amount: req.body?.amount,
    cardType: field(req.body?.card_type),
    bankTranId: field(req.body?.bank_tran_id),
    storeAmount: req.body?.store_amount,
    status,
  });
  send(res, 200, "IPN processed.", { ok: result.ok, orderId: result.order?._id });
});

function sendPaginated(
  res: Response,
  status: number,
  message: string,
  result: { items: unknown[]; pagination: unknown; summary?: unknown },
) {
  res.status(status).json({
    success: true,
    message,
    data: result.items,
    pagination: result.pagination,
    ...(result.summary ? { summary: result.summary } : {}),
  });
}

export const listMyPayments = asyncHandler(async (req: Request, res: Response) => {
  const result = await paymentService.listPayments(actorOf(req), {
    status: field(req.query.status),
    search: field(req.query.search),
    page: req.query.page,
    limit: req.query.limit,
  });
  sendPaginated(res, 200, "Payment history fetched successfully.", result);
});

export const listAllPayments = asyncHandler(async (req: Request, res: Response) => {
  const actor = actorOf(req);
  if (actor.role !== "admin") throw new AppError(403, "Only admins can view all transactions.");
  const result = await paymentService.listPayments(actor, {
    status: field(req.query.status),
    search: field(req.query.search),
    page: req.query.page,
    limit: req.query.limit,
  });
  sendPaginated(res, 200, "Transactions fetched successfully.", result);
});

/** Public, limited receipt payload for /payment/success|fail|cancel pages. */
export const getReceipt = asyncHandler(async (req: Request, res: Response) => {
  const receipt = await paymentService.getPublicReceipt(
    field(req.query.tranId) || field(req.body?.tranId),
  );
  send(res, 200, "Receipt fetched successfully.", receipt);
});

export const analytics = asyncHandler(async (_req: Request, res: Response) => {
  const data = await paymentService.getPaymentAnalytics();
  send(res, 200, "Payment analytics fetched successfully.", data);
});

export default {
  initPayment,
  handleSuccess,
  handleFail,
  handleCancel,
  ipn,
  getReceipt,
  listMyPayments,
  listAllPayments,
  analytics,
};
