import "dotenv/config";
import type { IncomingMessage, ServerResponse } from "node:http";
import app from "./app.ts";
import { connectToMongoDB } from "./config/db.ts";

let connection: Promise<unknown> | null = null;

/** Vercel serverless entry: reuse the MongoDB connection across warm invocations. */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!connection) {
    connection = connectToMongoDB().catch((error) => {
      connection = null;
      throw error;
    });
  }
  await connection;
  return app(req, res);
}
