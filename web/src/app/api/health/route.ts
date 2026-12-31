import { connection } from "next/server";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";

export async function GET() {
  // Always answer per request; never prerender at build time.
  await connection();
  try {
    await db().query("SELECT NOW()");
    return ok({ message: "SellEx backend and Neon database are connected!" });
  } catch (error) {
    console.error("Database connection error:", (error as Error).message);
    return fail("Database connection failed.", 500);
  }
}
