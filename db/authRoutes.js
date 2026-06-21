const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const db = require("./db");
const { authenticateToken, JWT_SECRET } = require("./authMiddleware");

const router = express.Router();

// Hardcoded default fallback Client ID for Google Identity Services
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "1028711456209-googleclientidplaceholder.apps.googleusercontent.com";
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

/**
 * GET /api/auth/config
 * Returns public authentication configuration parameters to the client.
 */
router.get("/config", (req, res) => {
  return res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID
  });
});

/**
 * POST /api/auth/register
 * Registers a new user with a securely hashed password and optional email.
 */
router.post("/register", async (req, res) => {
  const { username, password, email } = req.body;

  const trimmedUsername = username ? username.trim() : "";
  const trimmedPassword = password ? password.trim() : "";
  const trimmedEmail = email ? email.trim().toLowerCase() : "";

  if (!trimmedUsername || !trimmedPassword) {
    return res.status(400).json({ message: "Username and password are required." });
  }

  if (trimmedUsername.length < 3) {
    return res.status(400).json({ message: "Username must be at least 3 characters." });
  }

  if (trimmedPassword.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters." });
  }

  try {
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
    const expiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes validity
    const needsVerification = trimmedEmail ? 0 : 1;

    // Insert user into database
    await database.run(
      "INSERT INTO users (username, password_hash, email, otp_code, otp_expires, is_verified) VALUES (?, ?, ?, ?, ?, ?)",
      [trimmedUsername, passwordHash, trimmedEmail || null, trimmedEmail ? otpCode : null, trimmedEmail ? expiry.toISOString() : null, needsVerification]
    );

    if (trimmedEmail) {
      console.log("\n=======================================================");
      console.log(`✉️ REGISTRATION OTP code for user: ${trimmedUsername}`);
      console.log(`Email: ${trimmedEmail}`);
      console.log(`OTP Code: ${otpCode}`);
      console.log("=======================================================\n");
      
      return res.status(201).json({
        message: "Registration successful! A 6-digit OTP has been sent to your email (check server logs). Please verify it to activate your account.",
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
router.post("/login", async (req, res) => {
  const { username, password } = req.body;

  const trimmedUsername = username ? username.trim() : "";
  const trimmedPassword = password ? password.trim() : "";

  if (!trimmedUsername || !trimmedPassword) {
    return res.status(400).json({ message: "Username and password are required." });
  }

  try {
    const database = await db.getDB();

    // Find user by username
    const user = await database.get("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [trimmedUsername]);
    if (!user) {
      return res.status(401).json({ message: "Invalid username or password." });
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
      { id: user.id, username: user.username },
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
    
    // Return user details (without password hash!)
    return res.json({
      id: user.id,
      username: user.username,
      avatar_url: user.avatar_url,
      mmr: user.mmr,
      league: user.league,
      wins: user.wins,
      losses: user.losses,
      singleplayer_highscore: user.singleplayer_highscore || 0,
    });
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
    const database = await db.getDB();
    const user = await database.get(
      "SELECT id, username, email, avatar_url, mmr, league, wins, losses, singleplayer_highscore, created_at FROM users WHERE id = ?",
      [req.user.id]
    );

    if (!user) {
      return res.status(404).json({ message: "User profile not found." });
    }

    return res.json(user);
  } catch (err) {
    console.error("Error fetching self profile:", err);
    return res.status(500).json({ message: "Server error loading profile." });
  }
});

/**
 * POST /api/auth/forgot-password
 * Generates a secure reset token and prints it to the console logs.
 */
router.post("/forgot-password", async (req, res) => {
  const { email } = req.body;
  const trimmedEmail = email ? email.trim().toLowerCase() : "";

  if (!trimmedEmail) {
    return res.status(400).json({ message: "Email address is required." });
  }

  try {
    const database = await db.getDB();
    const user = await database.get("SELECT * FROM users WHERE LOWER(email) = ?", [trimmedEmail]);
    
    if (!user) {
      return res.status(404).json({ message: "No user found with this email address." });
    }

    // Generate secure 6-digit OTP code instead of long hex string
    const token = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date(Date.now() + 15 * 60 * 1000); // 15 mins validity

    // Store token and expiration in DB
    await database.run(
      "UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?",
      [token, expiry.toISOString(), user.id]
    );

    // Simulate sending email by logging reset token & URL link to server terminal
    console.log("\n=======================================================");
    console.log(`🔑 PASSWORD RESET REQUEST (OTP) for user: ${user.username}`);
    console.log(`Email: ${user.email}`);
    console.log(`OTP Code: ${token}`);
    console.log("=======================================================\n");

    return res.json({ 
      message: "Password reset OTP code generated! Please check the server terminal logs." 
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
router.post("/reset-password", async (req, res) => {
  const { token, password } = req.body;
  const trimmedToken = token ? token.trim() : "";
  const trimmedPassword = password ? password.trim() : "";

  if (!trimmedToken || !trimmedPassword) {
    return res.status(400).json({ message: "OTP code and new password are required." });
  }

  if (trimmedPassword.length < 6) {
    return res.status(400).json({ message: "New password must be at least 6 characters." });
  }

  try {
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
router.post("/google", async (req, res) => {
  const { credential } = req.body;

  if (!credential) {
    return res.status(400).json({ message: "Google ID token is required." });
  }

  try {
    let payload;
    try {
      // In production, verify the cryptographic signature of the token against Google's public certs
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    } catch (verErr) {
      console.warn("[Google Auth] Signature verification failed or developer client ID is a placeholder:", verErr.message);
      
      // Fallback/Mock mode for local developers who are testing the flow without registering standard client credentials:
      // JWT is separated by periods: Header.Payload.Signature. The payload is Base64Url encoded JSON.
      const parts = credential.split(".");
      if (parts.length === 3) {
        const decodedPayload = Buffer.from(parts[1], "base64").toString("utf-8");
        payload = JSON.parse(decodedPayload);
        console.log("[Google Auth] Sandboxing mode: Decoded ID token successfully:", payload.email);
      } else {
        throw new Error("Invalid Google ID token format.");
      }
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

      // Fetch the newly created user record
      user = await database.get("SELECT * FROM users WHERE LOWER(email) = ?", [email]);
      console.log(`[Google Auth] Created new Google OAuth profile for user: ${username} (${email})`);
    } else {
      console.log(`[Google Auth] User logged in via Google OAuth: ${user.username} (${email})`);
    }

    // Generate JWT token containing our session payload
    const token = jwt.sign(
      { id: user.id, username: user.username },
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

    return res.json({
      id: user.id,
      username: user.username,
      avatar_url: user.avatar_url,
      mmr: user.mmr,
      league: user.league,
      wins: user.wins,
      losses: user.losses,
      singleplayer_highscore: user.singleplayer_highscore || 0,
    });
  } catch (err) {
    console.error("[Google Auth] Error during Google login:", err);
    return res.status(500).json({ message: "Server error during Google login." });
  }
});

// Simple in-memory cache variables for the leaderboard
let cachedLeaderboard = null;
let leaderboardCacheTime = 0;

/**
 * GET /api/auth/leaderboard
 * Returns the top 10 registered players sorted by MMR descending.
 * Caches database queries for 30 seconds in memory to reduce server stress.
 */
router.get("/leaderboard", async (req, res) => {
  const now = Date.now();
  if (cachedLeaderboard && (now - leaderboardCacheTime < 30 * 1000)) {
    return res.json(cachedLeaderboard);
  }

  try {
    const database = await db.getDB();
    const rows = await database.all(
      "SELECT username, mmr, league, wins, losses FROM users ORDER BY mmr DESC LIMIT 10"
    );
    cachedLeaderboard = rows;
    leaderboardCacheTime = now;
    return res.json(rows);
  } catch (err) {
    console.error("[Leaderboard] Error fetching rankings:", err);
    return res.status(500).json({ message: "Error loading leaderboard." });
  }
});

/**
 * POST /api/auth/verify-otp
 * Verifies the 6-digit OTP code to activate the user's account.
 */
router.post("/verify-otp", async (req, res) => {
  const { username, otp } = req.body;
  const trimmedUsername = username ? username.trim() : "";
  const trimmedOtp = otp ? otp.trim() : "";

  if (!trimmedUsername || !trimmedOtp) {
    return res.status(400).json({ message: "Username and OTP code are required." });
  }

  try {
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
router.post("/resend-otp", async (req, res) => {
  const { username } = req.body;
  const trimmedUsername = username ? username.trim() : "";

  if (!trimmedUsername) {
    return res.status(400).json({ message: "Username is required." });
  }

  try {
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
    const expiry = new Date(Date.now() + 15 * 60 * 1000); // 15 mins

    await database.run(
      "UPDATE users SET otp_code = ?, otp_expires = ? WHERE id = ?",
      [otpCode, expiry.toISOString(), user.id]
    );

    console.log("\n=======================================================");
    console.log(`✉️ RESENT REGISTRATION OTP code for user: ${user.username}`);
    console.log(`Email: ${user.email}`);
    console.log(`OTP Code: ${otpCode}`);
    console.log("=======================================================\n");

    return res.json({ message: "A new OTP code has been logged to the server console." });
  } catch (err) {
    console.error("[Auth] Error resending OTP:", err);
    return res.status(500).json({ message: "Server error during OTP resend request." });
  }
});

module.exports = router;
