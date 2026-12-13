import { Elysia } from "elysia";
import { sql } from "drizzle-orm";
import { db } from "../db";

export const healthRoute = new Elysia().get("/health", async ({ set }) => {
  try {
    await db.execute(sql`SELECT 1`);
    return { status: "ok", database: "connected" };
  } catch (error) {
    set.status = 503;
    return {
      status: "error",
      database: "disconnected",
      message: error instanceof Error ? error.message : "Unknown database error",
    };
  }
});
