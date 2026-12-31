import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { fail, ok, readBody } from "@/lib/http";
import { getSession } from "@/lib/session";

export async function POST(request: Request) {
  try {
    const { customerId } = await getSession();
    if (!customerId) return fail("Please sign in first.", 401);

    const { currentPassword, newPassword, confirmNewPassword } = await readBody(request);
    if (!currentPassword || !newPassword || !confirmNewPassword) {
      return fail("Please fill in all password fields.");
    }
    if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 72) {
      return fail("New password must contain 8 to 72 characters.");
    }
    if (newPassword !== confirmNewPassword) return fail("New passwords do not match.");
    if (currentPassword === newPassword) {
      return fail("Your new password must be different from your current password.");
    }

    const result = await db().query("SELECT password_hash FROM customers WHERE id = $1", [customerId]);
    if (!result.rows.length) return fail("Customer account not found.", 404);

    if (!(await bcrypt.compare(String(currentPassword), result.rows[0].password_hash))) {
      return fail("Your current password is incorrect.");
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await db().query("UPDATE customers SET password_hash = $1, updated_at = NOW() WHERE id = $2", [newHash, customerId]);
    return ok({ message: "Your password has been changed successfully." });
  } catch (error) {
    console.error("Change password error:", (error as Error).message);
    return fail("Could not change your password. Please try again.", 500);
  }
}
