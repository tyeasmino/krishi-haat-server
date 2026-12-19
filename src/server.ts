import "dotenv/config";
import app from "./app.ts";
import { connectToMongoDB } from "./config/db.ts";

const port = Number(process.env.PORT ?? 5000);

async function start() {
  try {
    await connectToMongoDB();
    app.listen(port, () => {
      console.log(`KrishiHaat API listening on http://localhost:${port}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

start();
