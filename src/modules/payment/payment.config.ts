/** SSLCommerz sandbox credentials stay on the server only. */
const clean = (value: string | undefined, fallback: string) =>
  (value ?? fallback).replace(/\/$/, "");

export const PAYMENT_MODE = process.env.PAYMENT_MODE === "demo" ? "demo" : "sslcommerz";

const SSL_HOST =
  process.env.SSLCOMMERZ_ENV === "live"
    ? "https://securepay.sslcommerz.com"
    : "https://sandbox.sslcommerz.com";

export const SSL_INIT_URL = `${SSL_HOST}/gwprocess/v4/api.php`;
export const SSL_VALIDATE_URL = `${SSL_HOST}/validator/api/validationserverAPI.php`;

export const SSL_STORE_ID = process.env.SSLCOMMERZ_STORE_ID ?? "";
export const SSL_STORE_PASSWORD = process.env.SSLCOMMERZ_STORE_PASSWORD ?? "";

/** Browser-facing web app (success/fail/cancel pages). */
export const WEB_URL = clean(process.env.WEB_ORIGIN, "http://localhost:3000");

/** Public API base used for SSLCommerz callbacks. Set this on deployment. */
export const CALLBACK_BASE_URL = clean(
  process.env.PAYMENT_CALLBACK_BASE_URL ?? process.env.BETTER_AUTH_URL,
  "http://localhost:5000",
);

export const hasSslCredentials = Boolean(SSL_STORE_ID && SSL_STORE_PASSWORD);
