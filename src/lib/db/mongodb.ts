import mongoose from "mongoose";

// Server-only. Never import from a client component.

export class DatabaseConfigError extends Error {
  constructor(public readonly kind: "missing_uri" | "malformed_uri", message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export class DatabaseConnectionError extends Error {
  constructor(public readonly diagnostic: string) {
    super("Database connection failed. Check MongoDB Atlas network access, database user, and MONGODB_URI.");
    this.name = "DatabaseConnectionError";
  }
}

type MongooseCache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };

// Reuse one connection across hot reloads in dev and across invocations in serverless.
const globalForMongoose = globalThis as typeof globalThis & { __mongoose?: MongooseCache };
const cache: MongooseCache = (globalForMongoose.__mongoose ??= { conn: null, promise: null });

/** Validates the shape without exposing any part of the URI in an error or log. */
export function validateMongoUri(value: string | undefined): string {
  if (value === undefined || value.trim() === "") {
    throw new DatabaseConfigError("missing_uri", "Database is not configured. Add MONGODB_URI in the deployment environment.");
  }
  if (value !== value.trim()) {
    throw new DatabaseConfigError("malformed_uri", "Database configuration is invalid. MONGODB_URI must not have surrounding spaces.");
  }

  try {
    const parsed = new URL(value);
    if (!(parsed.protocol === "mongodb:" || parsed.protocol === "mongodb+srv:") || !parsed.hostname) throw new Error("invalid MongoDB URI");
  } catch {
    throw new DatabaseConfigError("malformed_uri", "Database configuration is invalid. MONGODB_URI must start with mongodb:// or mongodb+srv:// and use a complete Atlas URI.");
  }
  return value;
}

function safeDiagnostic(error: unknown): string {
  if (!(error instanceof Error)) return "unknown_error";
  if (error.name === "MongoParseError") return "malformed_uri";
  if (error.name === "MongoServerSelectionError") return "server_selection_error";
  if (error.name === "MongoServerError") return "server_error";
  return "connection_error";
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;
  const uri = validateMongoUri(process.env.MONGODB_URI);
  cache.promise ??= mongoose.connect(uri, { bufferCommands: false, serverSelectionTimeoutMS: 8000 });
  try {
    cache.conn = await cache.promise;
  } catch (error) {
    cache.promise = null;
    const diagnostic = safeDiagnostic(error);
    console.error("[db] MongoDB connection failure", { errorType: "MongoDBConnectionError", diagnostic });
    if (diagnostic === "malformed_uri") {
      throw new DatabaseConfigError("malformed_uri", "Database configuration is invalid. Check the MONGODB_URI format in the deployment environment.");
    }
    throw new DatabaseConnectionError(diagnostic);
  }
  return cache.conn;
}
