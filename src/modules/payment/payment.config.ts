/** SSLCommerz sandbox credentials stay on the server only. */
const clean = (value: string | undefined, fallback: string) =>
  (value ?? fallback).replace(/\/$/, "");

export const PAYMENT_MODE = process.env.PAYMENT_MODE === "demo" ? "demo" : "sslcommerz";

export const SSL_STORE_ID = process.env.SSLCOMMERZ_STORE_ID ?? "";
export const SSL_STORE_PASSWORD = process.env.SSLCOMMERZ_STORE_PASSWORD ?? "";

/**
 * sslcommerz-lts expects a real boolean; "false" as a string is truthy.
 * The SDK uses this flag for both the init and validation hosts, so keep all
 * SSLCommerz calls on the same host.
 */
export const SSL_IS_LIVE =
  process.env.SSLCOMMERZ_ENV === "live" ||
  process.env.SSLCOMMERZ_STORE_IS_LIVE === "true";

const SSL_HOST = SSL_IS_LIVE
  ? "https://securepay.sslcommerz.com"
  : "https://sandbox.sslcommerz.com";

export const SSL_INIT_URL = `${SSL_HOST}/gwprocess/v4/api.php`;
export const SSL_VALIDATE_URL = `${SSL_HOST}/validator/api/validationserverAPI.php`;

/** Browser-facing web app (success/fail/cancel pages). */
const configuredWebUrl = clean(process.env.WEB_ORIGIN, "http://localhost:3000");
export const WEB_URL = (() => {
  try {
    return new URL(configuredWebUrl).origin;
  } catch {
    return configuredWebUrl;
  }
})();

/** Public API base used for SSLCommerz callbacks. Set this on deployment. */
export const CALLBACK_BASE_URL = clean(
  process.env.PAYMENT_CALLBACK_BASE_URL ?? process.env.BETTER_AUTH_URL,
  "http://localhost:5000",
);

/**
 * SSLCommerz redirects the browser back to a fixed URL, but the buyer may have
 * started checkout from localhost, 127.0.0.1 or a LAN address. Only origins
 * listed here are allowed so the redirect cannot be used for phishing.
 */
const ALLOWED_WEB_ORIGINS = new Set(
  [WEB_URL, ...(process.env.TRUSTED_ORIGINS ?? "").split(",")]
    .map((origin) => origin.trim())
    .filter(Boolean),
);

export function resolveWebOrigin(candidate?: string) {
  if (!candidate) return WEB_URL;
  try {
    const parsed = new URL(candidate);
    if (ALLOWED_WEB_ORIGINS.has(parsed.origin)) return parsed.origin;
  } catch {
    // Fall through to the configured origin.
  }
  return WEB_URL;
}

export const hasSslCredentials = Boolean(SSL_STORE_ID && SSL_STORE_PASSWORD);
