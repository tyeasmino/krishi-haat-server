# KrishiHaat — Server (Express + TypeScript)

Backend for the KrishiHaat farm-to-home harvest pre-order platform. Feature-based modules
(`auth`, `crop`, `batch`, `order`, `payment`, `ai`, `user`), MongoDB via `mongodb` driver with
BetterAuth's MongoDB adapter, SSLCommerz sandbox payments and Google Gemini AI.

## Live URL

- Server: `https://krishi-haat-server-five.vercel.app` (set `WEB_ORIGIN` to the deployed client URL)
- Local dev: `http://localhost:5000`

## Environment

Copy `.env.example` to `.env` and fill in MongoDB, BetterAuth, SSLCommerz and Gemini values.
`GEMINI_API_KEY` stays on the server only. On Vercel, set the same variables in Project Settings → Environment Variables.

| Variable | Purpose |
| :--- | :---- |
| `DB_USER`, `DB_PASSWORD` | MongoDB Atlas credentials |
| `BETTER_AUTH_SECRET` | BetterAuth signing secret |
| `BETTER_AUTH_URL` | Public API origin (defaults to `https://$VERCEL_URL` on Vercel) |
| `WEB_ORIGIN` | Deployed Next.js frontend origin (used for CORS, BetterAuth trusted origins and payment redirects) |
| `TRUSTED_ORIGINS` | Extra allowed origins (comma/space separated) |
| `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD` | SSLCommerz sandbox credentials |
| `PAYMENT_CALLBACK_BASE_URL` | Public API origin for SSLCommerz callbacks (defaults to `BETTER_AUTH_URL` / `VERCEL_URL`) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Google Gemini key and model (`gemini-3.5-flash-lite`, with automatic fallback) |

## AI features

- `POST /api/v1/ai/chat` (public): Harvest Assistant chatbot grounded in live open batches, active crops and platform rules, with conversation history.
- `POST /api/v1/ai/write-description` (operator/admin): writes an honest batch description from crop, district and quality note.
- `POST /api/v1/ai/suggest-price` (operator): suggests a fair per-kg BDT price from live batch prices.

## Deployment (Vercel)

Vercel auto-detects Express from `src/app.ts` (`export default app`) — no `vercel.json` or
custom build command is needed. `src/app.ts` caches the MongoDB connection across warm
invocations. Set `VERCEL_URL` (automatic) or `BETTER_AUTH_URL` to the deployed server origin,
and `WEB_ORIGIN` to your deployed frontend URL so CORS, BetterAuth cookies and SSLCommerz
success/fail/cancel redirects all target the live client.

## Seed data & demo accounts

Run `npm run seed` once against your MongoDB Atlas database (idempotent) to ensure
10 active crops, 2+ verified operators, 10+ harvest batches (open, sold out,
dispatched, delivered) and paid orders with `VALID` payment records.

Demo login (same as the client's quick demo buttons, password `Abcd1234`):

| Role | Email |
| :--- | :---- |
| Admin | `admin@gmail.com` |
| Operator | `operator1@gmail.com`, `operator2@gmail.com` |
| Buyer | `buyer1@gmail.com` |

## npm packages used

`express`, `cors`, `mongodb`, `better-auth`, `sslcommerz-lts`, `@google/genai`,
`dotenv`, `typescript`, `tsx`, `@types/node`, `@types/express`, `@types/cors`.

## Commands

```bash
npm install
npm run dev        # tsx watch src/server.ts
npm run seed       # idempotent demo seed
npm run build      # tsc -p tsconfig.build.json
npm run typecheck
npm start
```
