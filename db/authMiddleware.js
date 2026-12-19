const jwt = require("jsonwebtoken");

// Fail fast if JWT_SECRET is missing or weak — prevents silent session invalidation on every restart
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error(
    "❌ FATAL: JWT_SECRET environment variable must be set and at least 32 characters long. " +
    "Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\""
  );
}

/**
 * Extract JWT token uniformly from either:
 *  1. Authorization: Bearer <token> header (Mobile / API clients)
 *  2. httpOnly 'token' cookie (Web browser clients)
 */
function extractToken(req) {
  const authHeader = req.headers && req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  if (req.cookies && req.cookies.token) {
    return req.cookies.token;
  }

  // Fallback for raw cookie header if cookie-parser hasn't run
  const cookieHeader = req.headers && req.headers.cookie;
  if (typeof cookieHeader === "string") {
    const match = cookieHeader
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("token="));
    if (match) {
      return match.slice("token=".length).trim();
    }
  }

  return null;
}

/**
 * Extract JWT token from a Socket.IO handshake (supports mobile auth.token, Authorization header, or Web cookie).
 */
function extractSocketToken(socket) {
  const authToken = socket.handshake && socket.handshake.auth && socket.handshake.auth.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim();
  }

  const headers = (socket.request && socket.request.headers) || {};
  const authHeader = headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const cookieHeader = headers.cookie;
  if (typeof cookieHeader === "string") {
    const match = cookieHeader
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("token="));
    if (match) {
      return match.slice("token=".length).trim();
    }
  }

  return null;
}

/**
 * Synchronously verify a JWT string using the unified secret. Returns decoded payload or null.
 */
function verifyTokenString(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/**
 * HTTP Middleware: requires a valid JWT (via Bearer header or httpOnly cookie).
 */
function authenticateToken(req, res, next) {
  const token = extractToken(req);

  if (!token) {
    return res
      .status(401)
      .json({ message: "Access denied: No token provided." });
  }

  jwt.verify(token, JWT_SECRET, (err, decodedUser) => {
    if (err) {
      return res
        .status(403)
        .json({ message: "Access denied: Invalid or expired token." });
    }

    req.user = decodedUser;
    next();
  });
}

/**
 * HTTP Middleware: attaches req.user if a valid JWT is present, otherwise sets req.user = null (allows guests).
 */
function optionalAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }

  jwt.verify(token, JWT_SECRET, (err, decodedUser) => {
    req.user = err ? null : decodedUser;
    next();
  });
}

module.exports = {
  authenticateToken,
  optionalAuth,
  extractToken,
  extractSocketToken,
  verifyTokenString,
  JWT_SECRET,
};
