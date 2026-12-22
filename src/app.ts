import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import { connectToMongoDB } from "./config/db.ts";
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

// Serverless invocations do not run src/server.ts, so connect MongoDB lazily
// and reuse the connection across warm Vercel function instances.
let dbConnection: Promise<unknown> | null = null;
app.use(async (_req, _res, next) => {
  try {
    if (!dbConnection) {
      dbConnection = connectToMongoDB().catch((error) => {
        dbConnection = null;
        throw error;
      });
    }
    await dbConnection;
    next();
  } catch (error) {
    next(error);
  }
});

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

// Vercel invokes the default export directly; locally we also start a listener
// so `npm start` behaves as before.
const port = process.env.PORT ?? 5000;
if (process.env.VERCEL !== "1") {
  app.listen(port, () => {
    console.log(`Server is running at ${port}`);
  });
}

export default app;
