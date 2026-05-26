const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "crossteam_clash_secret_token_12345";

/**
 * HTTP Middleware to verify cookie JWT token and authorize routes.
 */
function authenticateToken(req, res, next) {
  const token = req.cookies && req.cookies.token;

  if (!token) {
    return res.status(401).json({ message: "Access denied: No token provided." });
  }

  jwt.verify(token, JWT_SECRET, (err, decodedUser) => {
    if (err) {
      return res.status(403).json({ message: "Access denied: Invalid or expired token." });
    }
    
    // Attach decoded user credentials to request
    req.user = decodedUser;
    next();
  });
}

module.exports = {
  authenticateToken,
  JWT_SECRET,
};
