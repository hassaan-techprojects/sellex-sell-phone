import "server-only";

// Response helpers that keep the old API's { success, message } JSON shape,
// so the existing front-end code keeps working during the move.
export function ok(body: Record<string, unknown> = {}, status = 200) {
  return Response.json({ success: true, ...body }, { status });
}

export function fail(message: string, status = 400, extra: Record<string, unknown> = {}) {
  return Response.json({ success: false, message, ...extra }, { status });
}

// Parse a JSON or form body without throwing on bad input.
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") || "";
  try {
    if (type.includes("application/json")) {
      const value = await request.json();
      return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    }
    if (type.includes("form")) {
      return Object.fromEntries((await request.formData()).entries());
    }
  } catch {
    // Fall through to an empty body; each route validates its own fields.
  }
  return {};
}

export function str(value: unknown, max = 200): string {
  return String(value ?? "").trim().slice(0, max);
}
