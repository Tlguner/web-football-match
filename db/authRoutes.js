const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const { OAuth2Client } = require("google-auth-library");
const db = require("./db");
const { authenticateToken, JWT_SECRET } = require("./authMiddleware");
const { DEFAULT_SPORT, getEnabledSports, parseSportOrRespond } = require("./sports");
const rateLimit = require("express-rate-limit");

const router = express.Router();

// General auth rate limiter for standard endpoints to protect against brute-force attacks
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: { message: "Too many authentication requests from this IP. Please try again after 15 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Stricter rate limiter for sensitive, resource-intensive (filesystem/email) endpoints
const otpResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 requests per 15 minutes
  message: { message: "Too many OTP/reset requests from this IP. Please try again after 15 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
});

function logOtpDebug(username, email, otpCode, type) {
  if (process.env.NODE_ENV === "production") {
    return; // Never write plaintext OTPs to file in production
  }
  const filePath = path.join(__dirname, "..", "otp_debug.log");
  const logMessage = `[${type}] Username: ${username} | Email: ${email} | OTP Code: ${otpCode} | Sent At: ${new Date().toISOString()} | Expires In: 2 minutes\n`;
  fs.appendFile(filePath, logMessage, (err) => {
    if (err) {
      console.error("Failed to write to otp_debug.log:", err);
    } else {
      console.log(`[OTP Debug Logged to file: otp_debug.log]`);
    }
  });
}

function parseStringField(value, { required = true, lowercase = false, maxLen = 512 } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) return { ok: false, error: "Required field is missing." };
    return { ok: true, value: "" };
  }
  if (typeof value !== "string") {
    return { ok: false, error: "Invalid input format." };
  }
  let s = value.trim();
  if (lowercase) s = s.toLowerCase();
  if (required && !s) {
    return { ok: false, error: "Required field is missing." };
  }
  if (s.length > maxLen) {
    return { ok: false, error: "Input exceeds maximum allowed length." };
  }
  return { ok: true, value: s };
}

function validatePassword(password) {
  if (password.length < 6) {
    return "Password must be at least 6 characters long.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must contain at least one uppercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must contain at least one number.";
  }
  if (!/[^a-zA-Z0-9]/.test(password)) {
    return "Password must contain at least one special character (e.g. !, @, #, $, etc.).";
  }
  
  const p = password.toLowerCase();
  const weakBlacklist = [
    "123456", "12345678", "123456789", "12345", "password", 
    "qwerty", "123123", "111111", "000000", "1234567890",
    "pass123", "password123", "admin123", "football123"
  ];
  if (weakBlacklist.includes(p)) {
    return "This password is too common/weak. Please choose a more secure password.";
  }
  
  // Repeated characters check (e.g. "aaaaaa", "111111")
  if (/^(.)\1+$/.test(p)) {
    return "Password cannot consist of identical repeated characters.";
  }
  return null;
}

function escapeHtml(str) {
  if (typeof str !== "string") return str;
  return str.replace(/[&<>"'/]/g, (match) => {
    const escapeMap = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#x27;",
      "/": "&#x2F;"
    };
    return escapeMap[match];
  });
}

function parseSenderAddress(raw) {
  const fallback = "CrossTeam Clash <noreply@crossteamclash.com>";
  const val = (raw || "").trim() || fallback;
  const match = val.match(/^(.+?)\s*<([^>]+)>$/);
  if (match) {
    return {
      formatted: `${match[1].trim()} <${match[2].trim()}>`,
      name: match[1].trim(),
      email: match[2].trim(),
    };
  }
  return { formatted: `CrossTeam Clash <${val}>`, name: "CrossTeam Clash", email: val };
}

async function sendOtpEmail(email, username, otpCode, type) {
  const subject = type === "registration"
    ? "Activate Your CrossTeam Clash Account"
    : "Reset Your CrossTeam Clash Password";

  const safeUsername = escapeHtml(username);

  const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e1e8ed; border-radius: 12px; background-color: #fafbfc;">
        <div style="text-align: center; border-bottom: 2px solid #10b981; padding-bottom: 15px;">
          <h2 style="color: #10b981; margin: 0; text-transform: uppercase;">CrossTeam Clash</h2>
          <p style="color: #657786; margin: 5px 0 0 0; font-size: 12px; font-weight: bold; text-transform: uppercase;">Football Grid Arena</p>
        </div>
        <div style="padding: 20px 10px; color: #292f33; line-height: 1.6;">
          <p>Hello <strong>${safeUsername}</strong>,</p>
          <p>Thank you for playing CrossTeam Clash! Here is your 6-digit verification code:</p>
          <div style="background-color: #f1f3f4; border: 1px dashed #10b981; text-align: center; padding: 15px; margin: 20px 0; border-radius: 8px;">
            <span style="font-size: 32px; font-weight: 900; letter-spacing: 5px; color: #10b981;">${otpCode}</span>
          </div>
          <p style="font-size: 12px; color: #657786;">This code is valid for exactly <strong>2 minutes</strong>. Please do not share this code with anyone.</p>
        </div>
        <div style="border-top: 1px solid #e1e8ed; padding-top: 15px; text-align: center; font-size: 11px; color: #657786;">
          <p>This is an automated message. Please do not reply directly to this email.</p>
        </div>
      </div>
    `;

  const sender = parseSenderAddress(process.env.EMAIL_FROM || process.env.SMTP_USER);

  // 1. Primary: Resend HTTPS API (Port 443 — works reliably on Render Free Tier & custom domains)
  const resendApiKey = (process.env.RESEND_API_KEY || "").trim();
  if (resendApiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: sender.formatted,
          to: [email],
          subject,
          html: htmlContent,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error("[Email/Resend] Failed (%s) sending OTP to %s: %s", res.status, email, errText);
        return false;
      }
      console.log("[Email/Resend] Successfully sent OTP email to %s", email);
      return true;
    } catch (err) {
      console.error("[Email/Resend] Network error sending OTP to %s: %s", email, err.message);
      return false;
    }
  }

  // 2. Secondary: Brevo HTTPS API (Port 443 — 300 free emails/day)
  const brevoApiKey = (process.env.BREVO_API_KEY || "").trim();
  if (brevoApiKey) {
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoApiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: sender.name, email: sender.email },
          to: [{ email }],
          subject,
          htmlContent,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error("[Email/Brevo] Failed (%s) sending OTP to %s: %s", res.status, email, errText);
        return false;
      }
      console.log("[Email/Brevo] Successfully sent OTP email to %s", email);
      return true;
    } catch (err) {
      console.error("[Email/Brevo] Network error sending OTP to %s: %s", email, err.message);
      return false;
    }
  }

  // 3. Fallback: Direct SMTP (local development only — Render Free Tier blocks outbound SMTP)
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    console.log(`[Email] No email provider configured (RESEND_API_KEY / BREVO_API_KEY / SMTP). OTP logged locally.`);
    return false;
  }

  try {
    const transporter = nodemailer.createTransport({
      host: host,
      port: parseInt(port, 10),
      secure: parseInt(port, 10) === 465,
      auth: {
        user: user,
        pass: pass,
      },
    });

    await transporter.sendMail({
      from: `"CrossTeam Clash" <${user}>`,
      to: email,
      subject: subject,
      html: htmlContent,
    });

    console.log("[SMTP] Successfully sent OTP email to %s", email);
    return true;
  } catch (err) {
    console.error("[SMTP] Error sending OTP email to %s:", email, err);
    return false;
  }
}

// Google Client IDs for Web + Mobile (iOS / Android) strict audience verification
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_AUDIENCES = [
  ...GOOGLE_CLIENT_ID.split(","),
  process.env.GOOGLE_IOS_CLIENT_ID || "",
  process.env.GOOGLE_ANDROID_CLIENT_ID || "",
]
  .map((s) => s.trim())
  .filter(Boolean);
const googleClient = GOOGLE_AUDIENCES.length > 0 ? new OAuth2Client(GOOGLE_AUDIENCES[0]) : null;

// Apple Sign-In allowed Bundle IDs / Service IDs (App Store Guideline 4.8)
const APPLE_AUDIENCES = (process.env.APPLE_CLIENT_ID || "com.crossteamclash.app")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

let appleJwksCache = { keys: null, fetchedAt: 0 };
const APPLE_JWKS_TTL_MS = 6 * 60 * 60 * 1000;

async function fetchAppleJwks(forceRefresh = false) {
  if (!forceRefresh && appleJwksCache.keys && Date.now() - appleJwksCache.fetchedAt < APPLE_JWKS_TTL_MS) {
    return appleJwksCache.keys;
  }
  const res = await fetch("https://appleid.apple.com/auth/keys");
  if (!res.ok) {
    throw new Error(`Failed to fetch Apple public keys (${res.status})`);
  }
  const data = await res.json();
  if (!data || !Array.isArray(data.keys)) {
    throw new Error("Invalid Apple JWKS response");
  }
  appleJwksCache = { keys: data.keys, fetchedAt: Date.now() };
  return data.keys;
}

async function verifyAppleIdentityToken(identityToken) {
  const decodedHeader = jwt.decode(identityToken, { complete: true });
  if (!decodedHeader || !decodedHeader.header || !decodedHeader.header.kid) {
    throw new Error("Malformed Apple identity token header");
  }

  const kid = decodedHeader.header.kid;
  let keys = await fetchAppleJwks(false);
  let jwk = keys.find((k) => k.kid === kid);
  if (!jwk) {
    // Key rotation fallback: refresh Apple JWKS once
    keys = await fetchAppleJwks(true);
    jwk = keys.find((k) => k.kid === kid);
  }
  if (!jwk) {
    throw new Error("Matching Apple public key not found");
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  return jwt.verify(identityToken, publicKey, {
    algorithms: ["RS256"],
    issuer: "https://appleid.apple.com",
    audience: APPLE_AUDIENCES,
  });
}

/**
 * GET /api/auth/config
 * Returns public authentication configuration parameters to the client.
 */
router.get("/config", (req, res) => {
  return res.json({
    googleClientId: GOOGLE_CLIENT_ID || null,
    enabledSports: getEnabledSports(),
  });
});

/**
 * POST /api/auth/register
 * Registers a new user with a securely hashed password and optional email.
 */
router.post("/register", authLimiter, async (req, res) => {
  try {
    const { username, password, email } = req.body || {};

    const u = parseStringField(username, { required: true, maxLen: 100 });
    const p = parseStringField(password, { required: true, maxLen: 200 });
    const e = parseStringField(email, { required: false, lowercase: true, maxLen: 255 });

    if (!u.ok || !p.ok) {
      return res.status(400).json({ message: "Valid username and password strings are required." });
    }
    if (!e.ok) {
      return res.status(400).json({ message: "Invalid email format." });
    }

    const trimmedUsername = u.value;
    const trimmedPassword = p.value;
    const trimmedEmail = e.value;

    if (trimmedUsername.length < 3) {
      return res.status(400).json({ message: "Username must be at least 3 characters." });
    }

    const pwdValidationError = validatePassword(trimmedPassword);
    if (pwdValidationError) {
      return res.status(400).json({ message: pwdValidationError });
    }

    const database = await db.getDB();
    
    // Check if username is already taken
    const existingUser = await database.get("SELECT id FROM users WHERE LOWER(username) = LOWER(?)", [trimmedUsername]);
    if (existingUser) {
      return res.status(400).json({ message: "Username is already taken." });
    }

    // Check if email is already taken
    if (trimmedEmail) {
      const existingEmail = await database.get("SELECT id FROM users WHERE LOWER(email) = LOWER(?)", [trimmedEmail]);
      if (existingEmail) {
        return res.status(400).json({ message: "Email address is already in use." });
      }
    }

    // Hash the password with bcryptjs (Blowfish cost factor = 10)
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(trimmedPassword, saltRounds);

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date(Date.now() + 2 * 60 * 1000); // 2 minutes validity
    const needsVerification = trimmedEmail ? 0 : 1;

    // Insert user into database and initialize default sport stats row
    const insertedUser = await database.get(
      "INSERT INTO users (username, password_hash, email, otp_code, otp_expires, is_verified) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
      [trimmedUsername, passwordHash, trimmedEmail || null, trimmedEmail ? otpCode : null, trimmedEmail ? expiry.toISOString() : null, needsVerification]
    );
    if (insertedUser && insertedUser.id) {
      await database.run(
        "INSERT INTO user_sport_stats (user_id, sport) VALUES (?, ?) ON CONFLICT (user_id, sport) DO NOTHING",
        [insertedUser.id, DEFAULT_SPORT]
      );
    }

    if (trimmedEmail) {
      logOtpDebug(trimmedUsername, trimmedEmail, otpCode, "REGISTRATION");
      
      // Attempt to send real email via SMTP
      await sendOtpEmail(trimmedEmail, trimmedUsername, otpCode, "registration");

      if (process.env.NODE_ENV !== "production") {
        console.log("\n=======================================================");
        console.log(`✉️ REGISTRATION OTP code for user: ${trimmedUsername}`);
        console.log(`Email: ${trimmedEmail}`);
        console.log(`OTP Code: ${otpCode}`);
        console.log("=======================================================\n");
      } else {
        console.log(`[Auth] OTP registration generated for user: ${trimmedUsername}`);
      }
      
      return res.status(201).json({
        message: "Registration successful! A verification code has been sent to your email address.",
        requireOtp: true,
        username: trimmedUsername
      });
    }

    console.log(`[Auth] User registered successfully (no email): ${trimmedUsername}`);
    return res.status(201).json({ message: "Registration successful! You can now log in with your password." });
  } catch (err) {
    console.error("Error during registration:", err);
    return res.status(500).json({ message: "Server error during registration. Please try again." });
  }
});

/**
 * POST /api/auth/login
 * Validates credentials and issues an httpOnly, sameSite secure JWT cookie.
 */
router.post("/login", authLimiter, async (req, res) => {
  try {
    const sport = parseSportOrRespond(req.query.sport, res);
    if (!sport) return;

    const { username, password } = req.body || {};

    const u = parseStringField(username, { required: true, maxLen: 255 });
    const p = parseStringField(password, { required: true, maxLen: 200 });

    if (!u.ok || !p.ok) {
      return res.status(400).json({ message: "Valid username and password strings are required." });
    }

    const trimmedUsername = u.value;
    const trimmedPassword = p.value;

    const database = await db.getDB();

    // Find user by username or email
    const user = await database.get(
      "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)",
      [trimmedUsername, trimmedUsername]
    );
    if (!user) {
      return res.status(401).json({ message: "Invalid username or email, or incorrect password." });
    }

    // Check if account is verified
    if (user.is_verified === 0) {
      return res.status(403).json({
        message: "Please verify your account using the OTP code sent to your email first.",
        requireOtp: true,
        username: user.username
      });
    }

    // Compare input password hash with database password hash
    const isPasswordValid = await bcrypt.compare(trimmedPassword, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ message: "Invalid username or password." });
    }

    // Generate JWT token containing payload
    const token = jwt.sign(
      { id: user.id, username: user.username, is_admin: user.is_admin || 0 },
      JWT_SECRET,
      { expiresIn: "7d" } // 7 Days session life
    );

    // Set cookie: httpOnly prevents XSS, sameSite prevents CSRF
    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production", // secure in prod
      sameSite: "strict",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in ms
    });

    console.log(`[Auth] User logged in: ${user.username}`);
    
    // Return user details (without password hash!), merging per-sport stats from user_sport_stats.
    // Mobile clients request a Bearer token explicitly via X-Client-Type: mobile so Web remains strictly httpOnly-cookie only.
    const stats = await db.getUserSportStats(database, user.id, sport);
    const isMobileClient = String(req.headers["x-client-type"] || "").toLowerCase() === "mobile";
    const responseBody = {
      id: user.id,
      username: user.username,
      avatar_url: user.avatar_url,
      mmr: stats.mmr,
      league: stats.league,
      wins: stats.wins,
      losses: stats.losses,
      singleplayer_highscore: stats.singleplayer_highscore,
      puzzle_best_streak: stats.puzzle_best_streak,
      is_admin: user.is_admin || 0,
      xp: user.xp || 0,
      level: user.level || 1,
    };
    if (isMobileClient) {
      responseBody.token = token;
    }
    return res.json(responseBody);
  } catch (err) {
    console.error("Error during login:", err);
    return res.status(500).json({ message: "Server error during login." });
  }
});

/**
 * POST /api/auth/logout
 * Clears the cookie token.
 */
router.post("/logout", (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict"
  });
  return res.json({ message: "Logged out successfully." });
});

/**
 * GET /api/auth/me
 * Protected profile route that queries the database to return fresh statistics.
 */
router.get("/me", authenticateToken, async (req, res) => {
  try {
    const sport = parseSportOrRespond(req.query.sport, res);
    if (!sport) return;

    const database = await db.getDB();
    const user = await database.get(
      "SELECT id, username, email, avatar_url, is_admin, xp, level, created_at FROM users WHERE id = ?",
      [req.user.id]
    );

    if (!user) {
      return res.status(404).json({ message: "User profile not found." });
    }

    const stats = await db.getUserSportStats(database, user.id, sport);
    return res.json({
      ...user,
      mmr: stats.mmr,
      league: stats.league,
      wins: stats.wins,
      losses: stats.losses,
      singleplayer_highscore: stats.singleplayer_highscore,
      puzzle_best_streak: stats.puzzle_best_streak,
    });
  } catch (err) {
    console.error("Error fetching self profile:", err);
    return res.status(500).json({ message: "Server error loading profile." });
  }
});

/**
 * POST /api/auth/forgot-password
 * Generates a secure reset token and prints it to the console logs.
 */
router.post("/forgot-password", otpResetLimiter, async (req, res) => {
  try {
    const { email } = req.body || {};
    const e = parseStringField(email, { required: true, lowercase: true, maxLen: 255 });

    if (!e.ok) {
      return res.status(400).json({ message: "Valid email address is required." });
    }
    const trimmedEmail = e.value;

    const database = await db.getDB();
    const user = await database.get("SELECT * FROM users WHERE LOWER(email) = ?", [trimmedEmail]);
    
    if (!user) {
      return res.status(404).json({ message: "No user found with this email address." });
    }

    // Generate secure 6-digit OTP code instead of long hex string
    const token = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date(Date.now() + 2 * 60 * 1000); // 2 mins validity

    // Store token and expiration in DB
    await database.run(
      "UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?",
      [token, expiry.toISOString(), user.id]
    );

    logOtpDebug(user.username, user.email, token, "PASSWORD RESET");

    // Attempt to send real email via SMTP
    await sendOtpEmail(user.email, user.username, token, "reset");

    // Simulate sending email by logging reset token & URL link to server terminal
    if (process.env.NODE_ENV !== "production") {
      console.log("\n=======================================================");
      console.log(`🔑 PASSWORD RESET REQUEST (OTP) for user: ${user.username}`);
      console.log(`Email: ${user.email}`);
      console.log(`OTP Code: ${token}`);
      console.log("=======================================================\n");
    } else {
      console.log(`[Auth] Password reset OTP generated for user: ${user.username}`);
    }

    return res.json({ 
      message: process.env.NODE_ENV === "production"
        ? "If the email matches an active account, a password reset code has been sent."
        : "Password reset OTP code generated! Please check the server terminal logs or otp_debug.log."
    });
  } catch (err) {
    console.error("[Auth] Error during forgot password request:", err);
    return res.status(500).json({ message: "Server error during password reset request." });
  }
});

/**
 * POST /api/auth/reset-password
 * Verifies the token and hashes the new password.
 */
router.post("/reset-password", otpResetLimiter, async (req, res) => {
  try {
    const { token, password } = req.body || {};
    const t = parseStringField(token, { required: true, maxLen: 64 });
    const p = parseStringField(password, { required: true, maxLen: 200 });

    if (!t.ok || !p.ok) {
      return res.status(400).json({ message: "Valid OTP code and new password are required." });
    }

    const trimmedToken = t.value;
    const trimmedPassword = p.value;

    const pwdValidationError = validatePassword(trimmedPassword);
    if (pwdValidationError) {
      return res.status(400).json({ message: pwdValidationError });
    }

    const database = await db.getDB();
    const user = await database.get(
      "SELECT * FROM users WHERE reset_token = ?", 
      [trimmedToken]
    );

    if (!user) {
      return res.status(400).json({ message: "Invalid password reset OTP code." });
    }

    // Check expiration date
    const expiryDate = new Date(user.reset_token_expires);
    if (expiryDate < new Date()) {
      return res.status(400).json({ message: "Password reset token has expired." });
    }

    // Hash the new password
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(trimmedPassword, saltRounds);

    // Update password, clear token
    await database.run(
      "UPDATE users SET password_hash = ?, reset_token = NULL, reset_token_expires = NULL WHERE id = ?",
      [passwordHash, user.id]
    );

    console.log(`[Auth] Password successfully reset for user: ${user.username}`);
    return res.json({ message: "Your password was successfully updated! You can now log in with your new password." });
  } catch (err) {
    console.error("[Auth] Error during password reset:", err);
    return res.status(500).json({ message: "Server error during password reset." });
  }
});

/**
 * POST /api/auth/google
 * Authenticates a Google ID Token, registering or logging in the user dynamically.
 */
router.post("/google", authLimiter, async (req, res) => {
  try {
    const sport = parseSportOrRespond(req.query.sport, res);
    if (!sport) return;

    const { credential } = req.body || {};

    if (GOOGLE_AUDIENCES.length === 0 || !googleClient) {
      return res.status(400).json({ message: "Google Authentication is not configured on this server." });
    }

    if (typeof credential !== "string" || !credential.trim()) {
      return res.status(400).json({ message: "Valid Google ID token is required." });
    }
    let payload;
    try {
      // Strictly verify cryptographic signature of Google ID Token against Google's public certs
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: GOOGLE_AUDIENCES,
      });
      payload = ticket.getPayload();
    } catch (verErr) {
      console.warn("[Google Auth] Signature verification failed:", verErr.message);
      return res.status(401).json({ message: "Invalid or unverified Google ID token." });
    }

    if (!payload || !payload.email) {
      return res.status(400).json({ message: "Google credentials could not be verified." });
    }

    const email = payload.email.toLowerCase();
    const name = payload.name || payload.given_name || email.split("@")[0];
    const picture = payload.picture || "default_avatar.svg";

    const database = await db.getDB();

    // 1. Find user by email
    let user = await database.get("SELECT * FROM users WHERE LOWER(email) = ?", [email]);

    if (!user) {
      // 2. Email not registered. Check if username is already taken
      let username = name.trim();
      
      // Ensure username is unique in database
      const existingUser = await database.get("SELECT id FROM users WHERE LOWER(username) = LOWER(?)", [username]);
      if (existingUser) {
        // Append random 4-digit number to guarantee uniqueness
        username = `${username}_${Math.floor(1000 + Math.random() * 9000)}`;
      }

      // Generate a long random secure password hash since they will login with Google
      const randomPassword = crypto.randomBytes(32).toString("hex");
      const passwordHash = await bcrypt.hash(randomPassword, 10);

      // Create new user in SQLite
      await database.run(
        "INSERT INTO users (username, password_hash, email, avatar_url) VALUES (?, ?, ?, ?)",
        [username, passwordHash, email, picture]
      );

      // Fetch the newly created user record and initialize default sport stats row
      user = await database.get("SELECT * FROM users WHERE LOWER(email) = ?", [email]);
      if (user && user.id) {
        await database.run(
          "INSERT INTO user_sport_stats (user_id, sport) VALUES (?, ?) ON CONFLICT (user_id, sport) DO NOTHING",
          [user.id, DEFAULT_SPORT]
        );
      }
      console.log(`[Google Auth] Created new Google OAuth profile for user: ${username} (${email})`);
    } else {
      console.log(`[Google Auth] User logged in via Google OAuth: ${user.username} (${email})`);
    }

    // Generate JWT token containing our session payload
    const token = jwt.sign(
      { id: user.id, username: user.username, is_admin: user.is_admin || 0 },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    // Set cookie: httpOnly prevents XSS, sameSite prevents CSRF
    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in ms
    });

    const stats = await db.getUserSportStats(database, user.id, sport);
    const isMobileClient = String(req.headers["x-client-type"] || "").toLowerCase() === "mobile";
    const responseBody = {
      id: user.id,
      username: user.username,
      avatar_url: user.avatar_url,
      mmr: stats.mmr,
      league: stats.league,
      wins: stats.wins,
      losses: stats.losses,
      singleplayer_highscore: stats.singleplayer_highscore,
      puzzle_best_streak: stats.puzzle_best_streak,
      is_admin: user.is_admin || 0,
      xp: user.xp || 0,
      level: user.level || 1,
    };
    if (isMobileClient) {
      responseBody.token = token;
    }
    return res.json(responseBody);
  } catch (err) {
    console.error("[Google Auth] Error during Google login:", err);
    return res.status(500).json({ message: "Server error during Google login." });
  }
});

/**
 * POST /api/auth/apple
 * Cryptographically verifies an Apple Sign-In identityToken against Apple's JWKS public keys.
 */
router.post("/apple", authLimiter, async (req, res) => {
  try {
    const sport = parseSportOrRespond(req.query.sport, res);
    if (!sport) return;

    const { identityToken, fullName } = req.body || {};

    if (typeof identityToken !== "string" || !identityToken.trim()) {
      return res.status(400).json({ message: "Valid Apple identity token is required." });
    }

    let payload;
    try {
      payload = await verifyAppleIdentityToken(identityToken.trim());
    } catch (verErr) {
      console.warn("[Apple Auth] Signature verification failed:", verErr.message);
      return res.status(401).json({ message: "Invalid or unverified Apple identity token." });
    }

    if (!payload || typeof payload.sub !== "string" || !payload.sub) {
      return res.status(401).json({ message: "Apple credentials could not be verified." });
    }

    const appleSub = payload.sub;
    const email = typeof payload.email === "string" && payload.email.trim()
      ? payload.email.trim().toLowerCase()
      : null;

    const database = await db.getDB();

    // 1. Prefer stable Apple subject ID (Apple only sends email on the very first sign-in)
    let user = await database.get("SELECT * FROM users WHERE apple_sub = ?", [appleSub]);

    // 2. Fallback: link existing account with matching verified email
    if (!user && email) {
      user = await database.get("SELECT * FROM users WHERE LOWER(email) = ?", [email]);
      if (user) {
        await database.run("UPDATE users SET apple_sub = ? WHERE id = ?", [appleSub, user.id]);
      }
    }

    if (!user) {
      let baseName = "";
      if (typeof fullName === "string" && fullName.trim()) {
        baseName = fullName.trim().slice(0, 24);
      } else if (email) {
        baseName = email.split("@")[0].slice(0, 24);
      } else {
        baseName = `Player_${appleSub.slice(-6)}`;
      }
      baseName = baseName.replace(/[^a-zA-Z0-9_\- ]/g, "").trim() || `Player_${Math.floor(1000 + Math.random() * 9000)}`;

      let username = baseName;
      const existingUser = await database.get("SELECT id FROM users WHERE LOWER(username) = LOWER(?)", [username]);
      if (existingUser) {
        username = `${baseName.slice(0, 18)}_${Math.floor(1000 + Math.random() * 9000)}`;
      }

      const randomPassword = crypto.randomBytes(32).toString("hex");
      const passwordHash = await bcrypt.hash(randomPassword, 10);

      await database.run(
        "INSERT INTO users (username, password_hash, email, avatar_url, apple_sub, is_verified) VALUES (?, ?, ?, ?, ?, 1)",
        [username, passwordHash, email, "default_avatar.svg", appleSub]
      );

      user = await database.get("SELECT * FROM users WHERE apple_sub = ?", [appleSub]);
      if (user && user.id) {
        await database.run(
          "INSERT INTO user_sport_stats (user_id, sport) VALUES (?, ?) ON CONFLICT (user_id, sport) DO NOTHING",
          [user.id, DEFAULT_SPORT]
        );
      }
      console.log(`[Apple Auth] Created new Apple Sign-In profile for user: ${username}`);
    } else {
      console.log(`[Apple Auth] User logged in via Apple Sign-In: ${user.username}`);
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, is_admin: user.is_admin || 0 },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const stats = await db.getUserSportStats(database, user.id, sport);
    const isMobileClient = String(req.headers["x-client-type"] || "").toLowerCase() === "mobile";
    const responseBody = {
      id: user.id,
      username: user.username,
      email: user.email,
      avatar_url: user.avatar_url,
      mmr: stats.mmr,
      league: stats.league,
      wins: stats.wins,
      losses: stats.losses,
      singleplayer_highscore: stats.singleplayer_highscore,
      puzzle_best_streak: stats.puzzle_best_streak,
      is_admin: user.is_admin || 0,
      xp: user.xp || 0,
      level: user.level || 1,
    };
    if (isMobileClient) {
      responseBody.token = token;
    }
    return res.json(responseBody);
  } catch (err) {
    console.error("[Apple Auth] Error during Apple login:", err);
    return res.status(500).json({ message: "Server error during Apple login." });
  }
});

/**
 * GET /api/auth/leaderboard
 * Returns the top 10 registered players for the requested sport.
 */
router.get("/leaderboard", async (req, res) => {
  const sport = parseSportOrRespond(req.query.sport, res);
  if (!sport) return;

  const type = req.query.type || "ranked"; // 'ranked' or 'singleplayer'

  try {
    const database = await db.getDB();
    if (type === "singleplayer") {
      const rows = await database.all(
        `SELECT u.username,
                COALESCE(s.singleplayer_highscore, 0) AS singleplayer_highscore,
                COALESCE(s.wins, 0) AS wins,
                COALESCE(s.losses, 0) AS losses
         FROM user_sport_stats s
         JOIN users u ON u.id = s.user_id
         WHERE s.sport = ?
         ORDER BY s.singleplayer_highscore DESC, u.username ASC
         LIMIT 10`,
        [sport]
      );
      return res.json(rows);
    } else {
      // Default: ranked MMR leaderboard for this sport
      const rows = await database.all(
        `SELECT u.username,
                COALESCE(s.mmr, 1000) AS mmr,
                COALESCE(s.league, 'Bronze V') AS league,
                COALESCE(s.wins, 0) AS wins,
                COALESCE(s.losses, 0) AS losses
         FROM user_sport_stats s
         JOIN users u ON u.id = s.user_id
         WHERE s.sport = ?
         ORDER BY s.mmr DESC, u.username ASC
         LIMIT 10`,
        [sport]
      );
      return res.json(rows);
    }
  } catch (err) {
    console.error("[Leaderboard] Error fetching rankings:", err);
    return res.status(500).json({ message: "Error loading leaderboard." });
  }
});

/**
 * POST /api/auth/verify-otp
 * Verifies the 6-digit OTP code to activate the user's account.
 */
router.post("/verify-otp", otpResetLimiter, async (req, res) => {
  try {
    const { username, otp } = req.body || {};
    const u = parseStringField(username, { required: true, maxLen: 100 });
    const o = parseStringField(otp, { required: true, maxLen: 20 });

    if (!u.ok || !o.ok) {
      return res.status(400).json({ message: "Valid username and OTP code are required." });
    }

    const trimmedUsername = u.value;
    const trimmedOtp = o.value;

    const database = await db.getDB();
    const user = await database.get("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [trimmedUsername]);
    
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    if (user.is_verified === 1) {
      return res.status(400).json({ message: "Account is already verified and active." });
    }

    if (!user.otp_code || user.otp_code !== trimmedOtp) {
      return res.status(400).json({ message: "Invalid OTP code." });
    }

    const expiryDate = new Date(user.otp_expires);
    if (expiryDate < new Date()) {
      return res.status(400).json({ message: "OTP code has expired. Please request a new one." });
    }

    // Verify user and clear OTP details
    await database.run(
      "UPDATE users SET is_verified = 1, otp_code = NULL, otp_expires = NULL WHERE id = ?",
      [user.id]
    );

    console.log(`[Auth] User account verified: ${user.username}`);
    return res.json({ message: "Account verified successfully! You can now log in." });
  } catch (err) {
    console.error("[Auth] Error verifying OTP:", err);
    return res.status(500).json({ message: "Server error during OTP verification." });
  }
});

/**
 * POST /api/auth/resend-otp
 * Generates and prints a new registration OTP code to the server logs.
 */
router.post("/resend-otp", otpResetLimiter, async (req, res) => {
  try {
    const { username } = req.body || {};
    const u = parseStringField(username, { required: true, maxLen: 100 });

    if (!u.ok) {
      return res.status(400).json({ message: "Valid username is required." });
    }
    const trimmedUsername = u.value;

    const database = await db.getDB();
    const user = await database.get("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [trimmedUsername]);

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    if (user.is_verified === 1) {
      return res.status(400).json({ message: "Account is already verified." });
    }

    if (!user.email) {
      return res.status(400).json({ message: "No email address associated with this account." });
    }

    // Generate new OTP
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date(Date.now() + 2 * 60 * 1000); // 2 mins

    await database.run(
      "UPDATE users SET otp_code = ?, otp_expires = ? WHERE id = ?",
      [otpCode, expiry.toISOString(), user.id]
    );

    logOtpDebug(user.username, user.email, otpCode, "REGISTRATION RESEND");

    // Attempt to send real email via SMTP
    await sendOtpEmail(user.email, user.username, otpCode, "registration");

     if (process.env.NODE_ENV !== "production") {
       console.log("\n=======================================================");
       console.log(`✉️ RESENT REGISTRATION OTP code for user: ${user.username}`);
       console.log(`Email: ${user.email}`);
       console.log(`OTP Code: ${otpCode}`);
       console.log("=======================================================\n");
     } else {
       console.log(`[Auth] OTP registration code resent for user: ${user.username}`);
     }

    return res.json({ 
      message: process.env.NODE_ENV === "production"
        ? "A new verification code has been sent to your email address."
        : "A new OTP code has been logged to the server console or otp_debug.log."
    });
  } catch (err) {
    console.error("[Auth] Error resending OTP:", err);
    return res.status(500).json({ message: "Server error during OTP resend request." });
  }
});

// NOTE: Client-driven POST /api/auth/award-xp was removed to prevent Broken Access Control.
// XP is now calculated and awarded exclusively server-side upon verified game actions.

/**
 * DELETE /api/auth/delete-account
 * Protected route that deletes the logged in user's profile and cleans up their cookie token.
 */
router.delete("/delete-account", authenticateToken, async (req, res) => {
  try {
    const database = await db.getDB();
    
    // Delete the user from the database by their ID
    const result = await database.run("DELETE FROM users WHERE id = ?", [req.user.id]);
    
    if (result.changes === 0) {
      return res.status(404).json({ message: "User not found or already deleted." });
    }

    // Clear the HTTP-only cookie token
    res.clearCookie("token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict"
    });

    console.log(`[Auth] User account deleted: ID ${req.user.id}`);
    return res.json({ message: "Your account and all associated data have been permanently deleted." });
  } catch (err) {
    console.error("[Auth] Error deleting account:", err);
    return res.status(500).json({ message: "Server error during account deletion." });
  }
});

module.exports = router;
