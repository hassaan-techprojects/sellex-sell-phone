const { Pool } = require("pg");

// Use explicit certificate + hostname verification. This also avoids the
// pg-connection-string sslmode alias warning on newer Node/Postgres clients.
function secureDatabaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is required.");
  const url = new URL(value);
  url.searchParams.set("sslmode", "verify-full");
  return url.toString();
}

const pool = new Pool({
  connectionString: secureDatabaseUrl(),
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on("error", (error) => {
  console.error("Unexpected database error:", error.message);
});

module.exports = pool;
