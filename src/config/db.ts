import "dotenv/config";
import { MongoClient } from "mongodb";

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.i2uahmj.mongodb.net/`;

export const client = new MongoClient(uri);
export const db = client.db("krishiHaat_DB");

export async function connectToMongoDB() {
  await client.connect();
  console.log("Connected to MongoDB");
  return client;
}

export async function disconnectFromMongoDB() {
  await client.close();
}
