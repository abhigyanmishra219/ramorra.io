import mongoose, { type Mongoose } from "mongoose";
import { assertServerContext, getMongoDbUri, logger } from "@/utils";

interface MongooseCache {
  conn: Mongoose | null;
  promise: Promise<Mongoose> | null;
}

declare global {
  var __mongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache = globalThis.__mongooseCache ?? {
  conn: null,
  promise: null,
};
globalThis.__mongooseCache = cache;

/**
 * Connects to MongoDB Atlas using a cached Mongoose instance across Next.js
 * hot reloads and serverless invocations.
 */
export async function connectToDatabase(): Promise<Mongoose> {
  assertServerContext();

  if (cache.conn && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  if (!cache.promise) {
    const uri = getMongoDbUri();

    cache.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 5000,
      })
      .then((mongooseInstance) => {
        logger.info("Connected to MongoDB Atlas via Mongoose");
        return mongooseInstance;
      })
      .catch((error) => {
        cache.promise = null;
        logger.error("MongoDB connection failed", {
          errorMessage: error instanceof Error ? error.message : "Unknown error",
        });
        throw error;
      });
  }

  cache.conn = await cache.promise;
  return cache.conn;
}
