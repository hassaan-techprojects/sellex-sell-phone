const express = require("express");
const session = require("express-session");
const pgSession = require("connect-pg-simple")(session);
const dotenv = require("dotenv");
const helmet = require("helmet");
const cors = require("cors");
const path = require("path");

dotenv.config();

const pool = require("./db");

const app = express();
const PORT = process.env.PORT || 5000;

// Trust the reverse proxy used by serverless hosting.
app.set("trust proxy", 1);

// Security and request middleware
app.use(helmet({ contentSecurityPolicy: { directives: { scriptSrc: ["'self'", "https://cdn.jsdelivr.net"], imgSrc: ["'self'", "data:", "https:"], frameSrc: ["'self'", "https:"] } } }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5000",
    credentials: true,
  })
);

// Session configuration
app.use(
  session({
    store: new pgSession({
      pool,
      tableName: "user_sessions",
      createTableIfMissing: true,
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);

// Serve SellEx frontend files
app.use(express.static(path.join(__dirname, "..")));

// Serve the homepage explicitly for the production root URL.
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "index.html"));
});

// Authentication routes
app.use("/api/auth", require("./routes/auth"));
app.use("/api/admin", require("./routes/board"));
app.use("/api/admin", require("./routes/admin").router);

// Database health check
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT NOW()");

    res.json({
      success: true,
      message: "SellEx backend and Neon database are connected!",
    });
  } catch (error) {
    console.error("Database connection error:", error.message);

    res.status(500).json({
      success: false,
      message: "Database connection failed.",
    });
  }
});

// Start a local server only when this file is run directly.
// Vercel imports the exported Express app instead.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`SellEx backend running at http://localhost:${PORT}`);
  });
}

module.exports = app;
