import express, { type NextFunction, type Request, type Response } from "express";
import type { NextApiRequest, NextApiResponse } from "next";
import { getIronSession } from "iron-session";
import { sessionOptions, type SessionData } from "@/lib/session-options";
import { db } from "@/lib/db";
import { priceFor, validReport } from "@/lib/price";
// The staff API, moved unchanged from the old Express server (server/routes).
import board from "@/legacy/routes/board";
import admin from "@/legacy/routes/admin";

// Hand the shared database pool and price calculation to the moved staff
// routes (see src/legacy/db.js and price.js).
(globalThis as typeof globalThis & { __sellexLegacy?: unknown }).__sellexLegacy = { db, priceFor, validReport };

// Staff requests to /api/admin/* that no app route handles are rewritten here
// (next.config.ts). Customer routes such as /api/admin/public-price stay in
// src/app/api and take priority.
const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

// Give the old routes the same signed-in session as the rest of the site.
// They read req.session.adminUserId / customerId and call
// req.session.destroy(callback) for inactive staff.
app.use(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const session = await getIronSession<SessionData>(req, res, sessionOptions());
    // iron-session's destroy() takes no callback and can't be reassigned,
    // so wrap the session and translate destroy(callback).
    const destroy = (callback?: () => void) => {
      session.destroy();
      callback?.();
    };
    (req as Request & { session: unknown }).session = new Proxy(session, {
      get: (target, key, receiver) => (key === "destroy" ? destroy : Reflect.get(target, key, receiver)),
    });
    next();
  } catch (error) {
    next(error);
  }
});

// The old server mounted both routers at /api/admin; requests arrive here
// under the rewritten path, so accept both.
const mounts = ["/api/admin", "/api/legacy/admin"];
app.use(mounts, board);
app.use(mounts, admin.router);

app.use((req: Request, res: Response) => {
  res.status(404).json({ success: false, message: "Not found." });
});

// Never send stack traces to the browser.
app.use((error: Error & { status?: number }, req: Request, res: Response, _next: NextFunction) => {
  void _next;
  console.error("Staff API error:", error.message);
  if (res.headersSent) return;
  res.status(error.status && error.status < 500 ? error.status : 500).json({
    success: false,
    message: error.status && error.status < 500 ? error.message : "Something went wrong. Please try again.",
  });
});

export const config = {
  api: { bodyParser: false, externalResolver: true, responseLimit: false },
};

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  return new Promise<void>((resolve) => {
    res.on("finish", resolve);
    res.on("close", resolve);
    app(req as unknown as Request, res as unknown as Response);
  });
}
