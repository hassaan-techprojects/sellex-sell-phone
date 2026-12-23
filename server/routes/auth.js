
const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const pool = require("../db");

const router = express.Router();

// ==========================================
// HELPERS
// ==========================================

// Generate customer ID: BL56 + 2 letters + 2 digits
function generateCustomerId() {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  const first = letters[crypto.randomInt(26)];
  const second = letters[crypto.randomInt(26)];
  const numbers = String(crypto.randomInt(100)).padStart(2, "0");

  return `BL56${first}${second}${numbers}`;
}

// Normalize Indian phone numbers to +91XXXXXXXXXX
function normalizeMobile(value) {
  const digits = String(value || "").replace(/\D/g, "");

  if (digits.length === 10) {
    return `+91${digits}`;
  }

  if (digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }

  return String(value || "").replace(/[\s()-]/g, "");
}

// ==========================================
// CUSTOMER REGISTRATION
// ==========================================

router.post("/register", async (req, res) => {
  try {
    const {
      fullName,
      mobileNumber,
      email,
      password,
      confirmPassword,
      city,
    } = req.body;

    if (
      !fullName ||
      !mobileNumber ||
      !email ||
      !password ||
      !confirmPassword
    ) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields.",
      });
    }

    const name = String(fullName).trim();
    const gmail = String(email).trim().toLowerCase();
    const mobile = normalizeMobile(mobileNumber);
    const customerCity = String(city || "").trim().slice(0, 80) || null;

    if (name.length < 2 || name.length > 150) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid full name.",
      });
    }

    if (!/^[a-zA-Z0-9._%+-]+@gmail\.com$/.test(gmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid Gmail address.",
      });
    }

    if (!/^\+91[6-9]\d{9}$/.test(mobile)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid Indian mobile number.",
      });
    }

    if (
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "Password must contain 8 to 72 characters.",
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Passwords do not match.",
      });
    }

    // Gmail duplicates are allowed.
    // Phone numbers must be unique.
    const existing = await pool.query(
      "SELECT id FROM customers WHERE mobile_number = $1 LIMIT 1",
      [mobile]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message:
          "This phone number is already registered. Please sign in instead.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    let customer;

    for (let attempt = 0; attempt < 10; attempt++) {
      const customerId = generateCustomerId();

      try {
        const result = await pool.query(
          `INSERT INTO customers
            (customer_id, full_name, mobile_number, email, password_hash, city)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, customer_id, full_name, mobile_number, email, city`,
          [customerId, name, mobile, gmail, passwordHash, customerCity]
        );

        customer = result.rows[0];
        break;
      } catch (error) {
        if (
          error.code === "23505" &&
          error.constraint === "customers_mobile_unique"
        ) {
          return res.status(409).json({
            success: false,
            message:
              "This phone number is already registered. Please sign in instead.",
          });
        }

        if (
          error.code === "23505" &&
          error.constraint?.includes("customer_id")
        ) {
          continue;
        }

        throw error;
      }
    }

    if (!customer) {
      return res.status(500).json({
        success: false,
        message: "Could not generate a customer ID. Please try again.",
      });
    }

    req.session.customerId = customer.id;

    req.session.save((error) => {
      if (error) {
        console.error("Session save error:", error.message);

        return res.status(500).json({
          success: false,
          message:
            "Account created, but login could not be started. Please sign in.",
        });
      }

      return res.status(201).json({
        success: true,
        message: "Your SellEx account has been created successfully.",
        customer,
      });
    });
  } catch (error) {
    console.error("Registration error:", error.message);

    res.status(500).json({
      success: false,
      message: "Registration failed. Please try again.",
    });
  }
});

// ==========================================
// CUSTOMER SIGN IN
// Gmail OR phone number + password
// ==========================================

router.post("/login", async (req, res) => {
  try {
    const identifier = String(
      req.body.identifier ||
      req.body.email ||
      req.body.mobileNumber ||
      req.body.phone ||
      ""
    ).trim();

    const password = req.body.password;

    if (!identifier || typeof password !== "string" || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Please enter your Gmail or phone number and password.",
      });
    }

    // Staff accounts are checked before customer accounts. Role is read only from the database.
    if (identifier.includes("@")) {
      let staffResult = { rows: [] };
      try {
        staffResult = await pool.query(
          "SELECT id, full_name, email, password_hash, role FROM admin_users WHERE LOWER(email)=$1 AND is_active=true LIMIT 1",
          [identifier.toLowerCase()]
        );
      } catch (staffTableError) {
        // Keep existing customer login available until the additive CRM migration is applied.
        if (staffTableError.code !== "42P01") throw staffTableError;
      }
      if (staffResult.rows[0]) {
        const staff = staffResult.rows[0];
        const matches = await bcrypt.compare(password, staff.password_hash);
        if (!matches) {
          return res.status(401).json({ success: false, message: "Invalid Gmail or password." });
        }
        return req.session.regenerate((error) => {
          if (error) return res.status(500).json({ success: false, message: "Could not start your session." });
          req.session.adminUserId = staff.id;
          req.session.staffRole = staff.role;
          req.session.customerId = null;
          req.session.save((saveError) => {
            if (saveError) return res.status(500).json({ success: false, message: "Could not save your login session." });
            return res.json({
              success: true,
              role: staff.role,
              message: "Signed in successfully.",
              staff: { id: staff.id, full_name: staff.full_name, email: staff.email, role: staff.role }
            });
          });
        });
      }
    }

    let result;

    if (identifier.includes("@")) {
      const gmail = identifier.toLowerCase();

      result = await pool.query(
        `SELECT id, customer_id, full_name, mobile_number,
                email, password_hash
         FROM customers
         WHERE LOWER(email) = $1
         ORDER BY id`,
        [gmail]
      );
    } else {
      const mobile = normalizeMobile(identifier);

      if (!/^\+91[6-9]\d{9}$/.test(mobile)) {
        return res.status(400).json({
          success: false,
          message:
            "Enter a valid Gmail address or Indian phone number.",
        });
      }

      result = await pool.query(
        `SELECT id, customer_id, full_name, mobile_number,
                email, password_hash
         FROM customers
         WHERE mobile_number = $1`,
        [mobile]
      );
    }

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid Gmail/phone number or password.",
      });
    }

    // If Gmail is shared by multiple accounts,
    // find the account whose password matches.
    let customer = null;

    for (const account of result.rows) {
      const passwordMatches = await bcrypt.compare(
        password,
        account.password_hash
      );

      if (passwordMatches) {
        customer = account;
        break;
      }
    }

    if (!customer) {
      return res.status(401).json({
        success: false,
        message: "Invalid Gmail/phone number or password.",
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        return res.status(500).json({
          success: false,
          message: "Could not start your session. Please try again.",
        });
      }

      req.session.customerId = customer.id;
      req.session.adminUserId = null;
      req.session.staffRole = null;

      req.session.save((saveError) => {
        if (saveError) {
          return res.status(500).json({
            success: false,
            message: "Could not save your login session.",
          });
        }

        delete customer.password_hash;

        res.json({
          success: true,
          role: "CUSTOMER",
          message: "Signed in successfully.",
          customer,
        });
      });
    });
  } catch (error) {
    console.error("Login error:", error.message);

    res.status(500).json({
      success: false,
      message: "Sign in failed. Please try again.",
    });
  }
});

// ==========================================
// CURRENT CUSTOMER PROFILE
// ==========================================

// Non-protected session probe for public-page navigation.
 // Unlike /me, this endpoint returns HTTP 200 when the visitor is signed out,
 // so the homepage can quietly keep its default Login / Sign up link.
router.get("/session", async (req, res) => {
  try {
    if (!req.session?.customerId) {
      return res.json({ success: true, authenticated: false, customer: null });
    }

    const result = await pool.query(
      `SELECT id, customer_id, full_name, mobile_number,
              email, city, phone_verified, created_at
       FROM customers
       WHERE id = $1`,
      [req.session.customerId]
    );

    if (!result.rows.length) {
      return res.json({ success: true, authenticated: false, customer: null });
    }

    return res.json({
      success: true,
      authenticated: true,
      customer: result.rows[0]
    });
  } catch (error) {
    console.error("Session status error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Could not check your session."
    });
  }
});

router.get("/me", async (req, res) => {
  try {
    if (!req.session.customerId) {
      return res.status(401).json({
        success: false,
        message: "You are not signed in.",
      });
    }

    const result = await pool.query(
      `SELECT id, customer_id, full_name, mobile_number,
              email, city, phone_verified, created_at
       FROM customers
       WHERE id = $1`,
      [req.session.customerId]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Customer account not found.",
      });
    }

    res.json({
      success: true,
      customer: result.rows[0],
    });
  } catch (error) {
    console.error("Profile error:", error.message);

    res.status(500).json({
      success: false,
      message: "Could not load your account.",
    });
  }
});

// ==========================================
// UPDATE CUSTOMER CITY
// ==========================================

router.post("/update-city", async (req, res) => {
  try {
    if (!req.session.customerId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in to update your city.",
      });
    }

    const city = String(req.body.city || "").trim();

    if (city.length < 2 || city.length > 80) {
      return res.status(400).json({
        success: false,
        message: "Please enter a city name between 2 and 80 characters.",
      });
    }

    const result = await pool.query(
      `UPDATE customers
       SET city = $1
       WHERE id = $2
       RETURNING id, customer_id, full_name, mobile_number, email, city, phone_verified, created_at`,
      [city, req.session.customerId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Customer account not found.",
      });
    }

    return res.json({
      success: true,
      message: "Your city has been updated successfully.",
      customer: result.rows[0],
    });
  } catch (error) {
    console.error("Update customer city error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Could not update your city. Please try again.",
    });
  }
});

// ==========================================
// CUSTOMER SELL REQUESTS
// ==========================================

router.get("/my-sell-requests", async (req, res) => {
  try {
    if (!req.session.customerId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in to view your sell requests.",
      });
    }

    const result = await pool.query(
      `SELECT
         request_id,
         device_details,
         evaluation_summary,
         quoted_price,
         final_price,
         request_status,
         created_at,
         updated_at
       FROM sell_requests
       WHERE customer_id = $1
       ORDER BY created_at DESC`,
      [req.session.customerId]
    );

    res.json({
      success: true,
      requests: result.rows,
    });
  } catch (error) {
    console.error("Sell requests error:", error.message);

    res.status(500).json({
      success: false,
      message: "Could not load your sell requests.",
    });
  }
});

// ==========================================
// CHANGE CUSTOMER PASSWORD
// ==========================================

router.post("/change-password", async (req, res) => {
  try {
    if (!req.session.customerId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in first.",
      });
    }

    const {
      currentPassword,
      newPassword,
      confirmNewPassword,
    } = req.body;

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all password fields.",
      });
    }

    if (
      typeof newPassword !== "string" ||
      newPassword.length < 8 ||
      newPassword.length > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "New password must contain 8 to 72 characters.",
      });
    }

    if (newPassword !== confirmNewPassword) {
      return res.status(400).json({
        success: false,
        message: "New passwords do not match.",
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message:
          "Your new password must be different from your current password.",
      });
    }

    const result = await pool.query(
      `SELECT password_hash
       FROM customers
       WHERE id = $1`,
      [req.session.customerId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Customer account not found.",
      });
    }

    const passwordMatches = await bcrypt.compare(
      currentPassword,
      result.rows[0].password_hash
    );

    if (!passwordMatches) {
      return res.status(400).json({
        success: false,
        message: "Your current password is incorrect.",
      });
    }

    const newPasswordHash = await bcrypt.hash(newPassword, 12);

    await pool.query(
      `UPDATE customers
       SET password_hash = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [newPasswordHash, req.session.customerId]
    );

    res.json({
      success: true,
      message: "Your password has been changed successfully.",
    });
  } catch (error) {
    console.error("Change password error:", error.message);

    res.status(500).json({
      success: false,
      message: "Could not change your password. Please try again.",
    });
  }
});

// ==========================================
// CUSTOMER LOG OUT
// ==========================================

router.post("/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        success: false,
        message: "Could not log out. Please try again.",
      });
    }

    res.clearCookie("connect.sid");

    res.json({
      success: true,
      message: "You have been logged out successfully.",
    });
  });
});

module.exports = router;
