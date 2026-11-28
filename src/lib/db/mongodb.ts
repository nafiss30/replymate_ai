import mongoose from "mongoose";

// Server-only. Never import from a client component.

export class DatabaseConfigError extends Error {
  constructor() {
    super("MONGODB_URI is not configured. Set it in .env.local, or use NEXT_PUBLIC_DEMO_MODE=true.");
    this.name = "DatabaseConfigError";
  }
}

type MongooseCache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };

// Reuse one connection across hot reloads in dev and across invocations in serverless.
const globalForMongoose = globalThis as typeof globalThis & { __mongoose?: MongooseCache };
const cache: MongooseCache = (globalForMongoose.__mongoose ??= { conn: null, promise: null });

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new DatabaseConfigError();
  cache.promise ??= mongoose.connect(uri, { bufferCommands: false, serverSelectionTimeoutMS: 8000 });
  try {
    cache.conn = await cache.promise;
  } catch (error) {
    cache.promise = null;
    throw error;
  }
  return cache.conn;
}
