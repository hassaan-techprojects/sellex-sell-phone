require("dotenv").config();
const bcrypt = require("bcryptjs");
const pool = require("../db");

(async () => {
  const fullName = String(process.env.SELLEX_ADMIN_NAME || "").trim();
  const email = String(process.env.SELLEX_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.SELLEX_ADMIN_PASSWORD;
  if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== "string" || password.length < 12 || password.length > 72) {
    console.error("Set SELLEX_ADMIN_NAME, SELLEX_ADMIN_EMAIL and SELLEX_ADMIN_PASSWORD (12–72 characters) in your private environment.");
    process.exitCode = 1;
    return;
  }
  try {
    const existing = await pool.query("SELECT COUNT(*)::int count FROM admin_users WHERE role='ADMIN'");
    if (existing.rows[0].count > 0) {
      console.error("An Admin already exists. Use the dashboard to manage Analysts; this bootstrap only creates the first Admin.");
      process.exitCode = 1;
      return;
    }
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      "INSERT INTO admin_users(full_name,email,password_hash,role) VALUES($1,$2,$3,'ADMIN') RETURNING id,full_name,email,role",
      [fullName, email, hash]
    );
    console.log("Initial SellEx Admin created:", result.rows[0].email);
  } catch (error) {
    console.error("Admin bootstrap failed:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
