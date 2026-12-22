const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const jwt = require("jsonwebtoken");

const TEST_SECRET = crypto.randomBytes(32).toString("hex");

test("authMiddleware fails fast when JWT_SECRET is missing or too short", () => {
  const prev = process.env.JWT_SECRET;
  const mwPath = require.resolve("../db/authMiddleware");

  try {
    delete process.env.JWT_SECRET;
    delete require.cache[mwPath];
    assert.throws(() => require("../db/authMiddleware"), /JWT_SECRET/);

    process.env.JWT_SECRET = "too-short";
    delete require.cache[mwPath];
    assert.throws(() => require("../db/authMiddleware"), /JWT_SECRET/);
  } finally {
    process.env.JWT_SECRET = prev || TEST_SECRET;
    delete require.cache[mwPath];
  }
});

test("unified authMiddleware extracts and verifies both Web cookie and Mobile Bearer token", () => {
  process.env.JWT_SECRET = TEST_SECRET;
  const mw = require("../db/authMiddleware");
  const token = jwt.sign({ id: 7, username: "striker" }, TEST_SECRET, { expiresIn: "1h" });

  assert.equal(mw.extractToken({ headers: { authorization: `Bearer ${token}` } }), token);
  assert.equal(mw.extractToken({ cookies: { token } }), token);
  assert.equal(mw.extractToken({ headers: { cookie: `a=1; token=${token}` } }), token);
  assert.equal(mw.extractSocketToken({ handshake: { auth: { token } } }), token);
  assert.equal(
    mw.extractSocketToken({ handshake: {}, request: { headers: { cookie: `token=${token}` } } }),
    token
  );
  assert.equal(mw.verifyTokenString(token).id, 7);
  assert.equal(mw.verifyTokenString("invalid.jwt.token"), null);
});

test("API routes reject malformed input types with 400 and removed client-trusted score routes return 404", async () => {
  process.env.JWT_SECRET = TEST_SECRET;
  const authRoutes = require("../db/authRoutes");
  const analyticsRoutes = require("../db/analyticsRoutes");
  const gameRoutes = require("../db/gameRoutes");

  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.use("/api/analytics", analyticsRoutes);
  app.use("/api/game", gameRoutes);
  app.use((err, req, res, next) => {
    if (err && (err.type === "entity.parse.failed" || (err instanceof SyntaxError && err.status === 400))) {
      return res.status(400).json({ error: "Invalid JSON payload." });
    }
    return res.status(500).json({ error: "Internal server error." });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const arrayPayload = JSON.stringify({
      username: ["a"],
      email: ["a@b.c"],
      token: ["123456"],
      password: ["Secret1!"],
      otp: ["123456"],
      credential: ["fake"],
      identityToken: ["fake"],
    });

    // 1. All auth endpoints must reject array inputs with 400 instead of crashing
    for (const ep of ["login", "register", "forgot-password", "reset-password", "verify-otp", "resend-otp", "google", "apple"]) {
      const res = await fetch(`${base}/api/auth/${ep}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: arrayPayload,
      });
      assert.equal(res.status, 400, `/api/auth/${ep} should return 400`);
    }

    // 1b. Forged / unsigned Apple identityToken must be strictly rejected with 401
    const forgedAppleRes = await fetch(`${base}/api/auth/apple`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identityToken: "not.a.valid.apple.jwt" }),
    });
    assert.equal(forgedAppleRes.status, 401, "/api/auth/apple must reject forged tokens with 401");

    // 2. Analytics log rejects non-string types with 400
    const analyticsRes = await fetch(`${base}/api/analytics/log`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: ["x"], eventType: ["y"] }),
    });
    assert.equal(analyticsRes.status, 400);

    // 3. Malformed JSON returns 400 cleanly
    const badJsonRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not-valid-json",
    });
    assert.equal(badJsonRes.status, 400);

    // 4. Removed client-trusted XP/score routes must return 404
    for (const removed of ["/api/auth/award-xp", "/api/game/singleplayer/highscore", "/api/game/puzzle/best-streak"]) {
      const res = await fetch(`${base}${removed}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xp: 1000000, score: 999999, streak: 999, source: "daily" }),
      });
      assert.equal(res.status, 404, `${removed} must be disabled (404)`);
    }

    // 5. verify-answer rejects missing/unknown questionId
    const missingQ = await fetch(`${base}/api/game/verify-answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(missingQ.status, 400);

    const unknownQ = await fetch(`${base}/api/game/verify-answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionId: "00000000-0000-0000-0000-000000000000", selectedOptionId: 1 }),
    });
    assert.equal(unknownQ.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
