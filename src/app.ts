import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import { getAllowedOrigins } from "./config/origins.ts";
import { attachAuthUser } from "./middlewares/auth.ts";
import { errorHandler, notFound } from "./middlewares/errorHandler.ts";
import { auth } from "./modules/auth/auth.ts";
import router from "./routes/index.ts";

const app: Express = express();
const allowedOrigins = getAllowedOrigins();

// CORS must run before the BetterAuth handler so preflight and credentialed
// requests from the Next.js app succeed.
app.use(
  cors({
    origin(origin, callback) {
      // Allow server-to-server / same-origin / curl requests with no Origin header.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// Mount BetterAuth BEFORE express.json() so its handler can read the raw body.
app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json());
// SSLCommerz posts form-encoded data to the callback routes.
app.use(express.urlencoded({ extended: true }));

// Attach Better Auth session user (if present) for all API routes.
app.use(attachAuthUser);

app.use("/api/v1", router);

app.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "KrishiHaat API is running.",
  });
});

app.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({ success: true, status: "ok" });
});

app.use(notFound);
app.use(errorHandler);

// On Vercel the exported app is invoked by @vercel/node. Locally we still
// start a listener so `npm start` behaves as before.
if (process.env.VERCEL !== "1") {
  app.listen(port, () => {
    console.log(`Server is running at ${port}`);
  });
}

export default app;
