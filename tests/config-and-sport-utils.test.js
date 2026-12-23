const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const express = require("express");
const cookieParser = require("cookie-parser");

// Ensure JWT_SECRET exists before requiring authRoutes (does not touch DB)
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
}

const authRoutes = require("../db/authRoutes");

async function startConfigServer() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth", authRoutes);

  return await new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("GET /api/auth/config returns enabledSports without requiring a database", async () => {
  const prevEnabled = process.env.ENABLED_SPORTS;
  const { server, baseUrl } = await startConfigServer();

  try {
    // Default (ENABLED_SPORTS unset) -> only football
    delete process.env.ENABLED_SPORTS;
    const defaultRes = await fetch(`${baseUrl}/api/auth/config`);
    assert.equal(defaultRes.status, 200);
    const defaultData = await defaultRes.json();
    assert.deepEqual(defaultData.enabledSports, ["football"]);
    assert.ok("googleClientId" in defaultData);

    // ENABLED_SPORTS=football,basketball -> both sports enabled
    process.env.ENABLED_SPORTS = "football,basketball";
    const multiRes = await fetch(`${baseUrl}/api/auth/config`);
    assert.equal(multiRes.status, 200);
    const multiData = await multiRes.json();
    assert.deepEqual(multiData.enabledSports, ["football", "basketball"]);
  } finally {
    if (prevEnabled === undefined) delete process.env.ENABLED_SPORTS;
    else process.env.ENABLED_SPORTS = prevEnabled;
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Pure frontend sport URL, storage key, and fame bonus helpers", async () => {
  const sportUtilsUrl = pathToFileURL(
    path.join(__dirname, "..", "frontend", "src", "config", "sportUtils.js")
  ).href;
  const footballCfgUrl = pathToFileURL(
    path.join(__dirname, "..", "frontend", "src", "config", "sports", "football.js")
  ).href;
  const basketballCfgUrl = pathToFileURL(
    path.join(__dirname, "..", "frontend", "src", "config", "sports", "basketball.js")
  ).href;

  const { buildSportUrl, buildSportStorageKey } = await import(sportUtilsUrl);
  const { footballFameBonus } = await import(footballCfgUrl);
  const { basketballFameBonus } = await import(basketballCfgUrl);

  // withSport / buildSportUrl
  assert.equal(buildSportUrl("/api/auth/me", "football"), "/api/auth/me?sport=football");
  assert.equal(buildSportUrl("/api/auth/me", "basketball"), "/api/auth/me?sport=basketball");
  assert.equal(
    buildSportUrl("/api/auth/leaderboard?type=ranked", "basketball"),
    "/api/auth/leaderboard?type=ranked&sport=basketball"
  );

  // sportKey / buildSportStorageKey
  assert.equal(buildSportStorageKey("crossteam_clash_onboarding_seen", "football"), "crossteam_clash_onboarding_seen");
  assert.equal(
    buildSportStorageKey("crossteam_clash_onboarding_seen", "basketball"),
    "crossteam_clash_onboarding_seen_basketball"
  );

  // Football fame bonus (exact baseline formula)
  assert.equal(footballFameBonus({ market_value: 0 }), 0);
  assert.equal(footballFameBonus({ market_value: 50000000 }), 0.35);
  assert.equal(footballFameBonus({ market_value: 150000000 }), 0.7);

  // Basketball fame bonus: min(0.7, max(0, (score - 9000) / 1000) * 0.7)
  assert.equal(basketballFameBonus({ popularity_score: 8500 }), 0);
  assert.equal(basketballFameBonus({ popularity_score: 9000 }), 0);
  assert.equal(basketballFameBonus({ popularity_score: 9500 }), 0.35);
  assert.equal(basketballFameBonus({ popularity_score: 10000 }), 0.7);
});
