import { ok } from "@/lib/http";
import { getSession } from "@/lib/session";

export async function POST() {
  (await getSession()).destroy();
  return ok({ message: "You have been logged out successfully." });
}
