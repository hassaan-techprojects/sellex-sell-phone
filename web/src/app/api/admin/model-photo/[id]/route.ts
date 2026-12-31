import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";

// Model photos that staff upload in the admin are stored in the database
// (model_photos.data, JPEG). The catalogue links to them as
// /api/admin/model-photo/<id>?v=<timestamp>, so they can be cached for a year.
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/admin/model-photo/[id]">) {
  const { id } = await ctx.params;
  const modelId = Number(id);
  if (!Number.isSafeInteger(modelId) || modelId <= 0) return new NextResponse(null, { status: 404 });
  try {
    const result = await db().query<{ data: Buffer }>("SELECT data FROM model_photos WHERE model_id=$1", [modelId]);
    const row = result.rows[0];
    if (!row) return new NextResponse(null, { status: 404 });
    return new NextResponse(new Uint8Array(row.data), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("Model photo:", error instanceof Error ? error.message : error);
    return new NextResponse(null, { status: 500 });
  }
}
