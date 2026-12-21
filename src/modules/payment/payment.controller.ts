import type { Request, Response } from "express";
import asyncHandler from "../../middlewares/asyncHandler.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import { PAYMENT_MODE, resolveWebOrigin, WEB_URL } from "./payment.config.ts";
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

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Local stand-in for the SSLCommerz hosted checkout when PAYMENT_MODE=demo. */
export const demoCheckout = (req: Request, res: Response) => {
  if (PAYMENT_MODE !== "demo") {
    res.status(404).json({ success: false, message: "Demo checkout is disabled." });
    return;
  }

  const orderId = field(req.query.orderId);
  const tranId = field(req.query.tranId);
  const amount = field(req.query.amount);

  res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Demo Payment Gateway · KrishiHaat</title>
<style>
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f3f7f2;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#152019;padding:20px}
  .card{width:min(430px,100%);background:#fff;border:1px solid #dce7dc;border-radius:22px;padding:30px;box-shadow:0 24px 70px -35px rgba(22,80,45,.45)}
  .tag{display:inline-block;background:#e6f5e9;color:#176b3a;border-radius:99px;padding:5px 12px;font-size:12px;font-weight:700}
  h1{font-size:23px;margin:16px 0 6px}p{color:#5f6f63;font-size:14px;line-height:1.6}
  .amount{font-size:36px;font-weight:800;color:#176b3a;margin:18px 0}
  .row{display:flex;justify-content:space-between;border-top:1px solid #eef2ee;padding:10px 0;font-size:13px}
  .row span:first-child{color:#718075}
  form{margin-top:18px}button{width:100%;padding:13px;border-radius:12px;border:0;font-size:15px;font-weight:700;cursor:pointer}
  .pay{background:#176b3a;color:#fff}.cancel{background:transparent;color:#718075;border:1px solid #dce7dc;margin-top:9px}
  button:disabled{cursor:wait;opacity:.75}
  .spinner{display:inline-block;width:14px;height:14px;margin-right:8px;vertical-align:-2px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite}
  @keyframes spin{to{transform:rotate(360deg)}}
  small{display:block;text-align:center;color:#89968c;margin-top:18px;font-size:11px}
</style></head><body>
<div class="card">
  <span class="tag">Demo gateway</span>
  <h1>Confirm your pre-order payment</h1>
  <p>This is a local simulation. In production the buyer is redirected to SSLCommerz.</p>
  <div class="amount">৳ ${escapeHtml(amount) || "0.00"}</div>
  <div class="row"><span>Order</span><strong>${escapeHtml(orderId)}</strong></div>
  <div class="row"><span>Transaction</span><strong>${escapeHtml(tranId)}</strong></div>
  <form method="post" action="/api/v1/payments/callback/success" onsubmit="return setBusy('Paying...')">
    <input type="hidden" name="tran_id" value="${escapeHtml(tranId)}">
    <input type="hidden" name="card_type" value="Demo bKash">
    <button class="pay" type="submit">Pay ৳ ${escapeHtml(amount) || "0.00"}</button>
  </form>
  <form method="post" action="/api/v1/payments/callback/cancel" onsubmit="return setBusy('Cancelling...')">
    <input type="hidden" name="tran_id" value="${escapeHtml(tranId)}">
    <button class="cancel" type="submit">Cancel payment</button>
  </form>
  <small>KrishiHaat · Sandbox simulation</small>
</div>
<script>
function setBusy(label) {
  var buttons = document.querySelectorAll('button');
  for (var i = 0; i < buttons.length; i += 1) {
    if (buttons[i].disabled) return false;
  }
  for (var j = 0; j < buttons.length; j += 1) {
    buttons[j].disabled = true;
  }
  var submit = document.activeElement && document.activeElement.tagName === 'BUTTON'
    ? document.activeElement
    : document.querySelector('.pay');
  if (submit) submit.innerHTML = '<span class="spinner"></span>' + label;
  return true;
}
</script>
</body></html>`);
};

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
  demoCheckout,
  getReceipt,
  listMyPayments,
  listAllPayments,
  analytics,
};
