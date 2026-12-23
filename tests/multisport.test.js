const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");

const CAN_RUN_DB_TESTS = Boolean(process.env.DATABASE_URL) && process.env.DATABASE_SSL === "disable";
const TEST_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
process.env.JWT_SECRET = TEST_SECRET;

let fetchCounter = 0;
function testFetch(url, options = {}) {
  fetchCounter += 1;
  const octet3 = Math.floor(fetchCounter / 250) % 250;
  const octet4 = (fetchCounter % 250) + 1;
  const headers = {
    ...(options.headers || {}),
    "X-Forwarded-For": `10.99.${octet3}.${octet4}`,
  };
  return fetch(url, { ...options, headers });
}

// Synthetic second sport config used strictly inside Görev 1 isolation tests
const MOCK_BASKETBALL_CONFIG = {
  key: "basketball",
  scoreColumn: "popularity_score",
  teamMatch: "exact",
  noRepeatPlayers: true,
  journeymanCap: 8,
  preferMultiTeamAnswer: false,
  easyLeagues: ["Eastern Conference", "Western Conference"],
  normalLeagues: ["Eastern Conference", "Western Conference"],
  eliteClubs: [],
  singleplayer: {
    recentTeamsMax: { easy: 2, normal: 2, hard: 2 },
    easyTeamPool: { type: "all", values: [], minCommon: 1 },
    normalTeamPool: { type: "all", values: [], minCommon: 1 },
    answerFilters: {
      easy: [{ min: 9750 }, { min: 9500 }, { min: 9000 }],
      normal: [{ min: 9000, maxExclusive: 9750 }, { min: 9000 }],
      hard: [{ maxExclusive: 9000 }],
    },
    distractorPrimary: {
      easy: { min: 9500 },
      normal: { min: 9000, maxExclusive: 9750 },
      hard: { maxExclusive: 9000 },
    },
    distractorFallbackHardMax: 9000,
    distractorRandomFallback: {
      easy: { min: 9000, requireTeamJoin: true },
      normal: { min: 9000, requireTeamJoin: true },
      hard: { maxExclusive: 9000, requireTeamJoin: false },
    },
  },
  puzzle: {
    minScore: 9500,
    minDistinctTeams: 3,
    useCleanName: false,
    teamLookupMode: "exact",
  },
  regionGroups: {
    east: ["Eastern Conference"],
    west: ["Western Conference"],
  },
  regionLabels: {
    east: "Eastern Conference",
    west: "Western Conference",
  },
  customDifficultyThresholds: { famous: 9500, elite: 9750 },
  damageTiers: [
    { minScore: 9900, damage: 400, tier: "Superstar" },
    { minScore: 9500, damage: 800, tier: "All-Star" },
    { minScore: -Infinity, damage: 1500, tier: "Role Player" },
  ],
  botNames: ["Bot Sixth Man"],
  botTeams: ["Test Hoops Alpha", "Test Hoops Beta"],
};

/**
 * Lightweight Socket.IO v4 WebSocket test client built on `ws` (no extra npm dependency).
 */
function connectSocketIO(port, authPayload) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    const listeners = new Map();
    const received = [];
    let settled = false;

    const client = {
      ws,
      received,
      emit(event, ...args) {
        ws.send(`42${JSON.stringify([event, ...args])}`);
      },
      on(event, fn) {
        if (!listeners.has(event)) listeners.set(event, []);
        listeners.get(event).push(fn);
      },
      waitFor(event, timeoutMs = 2000) {
        const existing = received.find((m) => m.event === event);
        if (existing) return Promise.resolve(existing.args[0]);
        return new Promise((res, rej) => {
          const t = setTimeout(() => rej(new Error(`Timeout waiting for socket event "${event}"`)), timeoutMs);
          client.on(event, (data) => {
            clearTimeout(t);
            res(data);
          });
        });
      },
      close() {
        return new Promise((res) => {
          if (ws.readyState === WebSocket.CLOSED) return res();
          ws.once("close", () => res());
          ws.close();
        });
      },
    };

    ws.on("message", (raw) => {
      const msg = raw.toString();
      if (msg === "2") {
        ws.send("3"); // Engine.IO pong
        return;
      }
      if (msg.startsWith("0")) {
        // Engine.IO open -> send Socket.IO CONNECT packet with auth payload
        ws.send(`40${JSON.stringify(authPayload || {})}`);
        return;
      }
      if (msg.startsWith("40")) {
        if (!settled) {
          settled = true;
          resolve(client);
        }
        return;
      }
      if (msg.startsWith("44")) {
        if (!settled) {
          settled = true;
          let errMsg = "Socket connect error";
          try {
            errMsg = JSON.parse(msg.slice(2)).message || errMsg;
          } catch {}
          ws.close();
          reject(new Error(errMsg));
        }
        return;
      }
      if (msg.startsWith("42")) {
        try {
          const [event, ...args] = JSON.parse(msg.slice(2));
          received.push({ event, args });
          const fns = listeners.get(event) || [];
          fns.forEach((fn) => fn(...args));
        } catch {}
      }
    });

    ws.on("error", (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

test(
  "Multi-sport core PostgreSQL integration suite",
  { skip: !CAN_RUN_DB_TESTS ? "DATABASE_URL must be set with DATABASE_SSL=disable; skipping PostgreSQL multi-sport tests." : false },
  async (t) => {
    const db = require("../db/db");
    const sports = require("../db/sports");
    const gameRoutes = require("../db/gameRoutes");
    const { server, io, startServer } = require("../server");

    const prevEnabledSports = process.env.ENABLED_SPORTS;
    sports.registerSport("basketball", MOCK_BASKETBALL_CONFIG);
    process.env.ENABLED_SPORTS = "football,basketball";

    const pool = db.getPool();
    const database = await db.getDB();

    // Ensure base tables exist on a fresh CI PostgreSQL instance
    const hasUsers = await database.get(
      "SELECT to_regclass('public.users') AS tbl"
    );
    if (!hasUsers || !hasUsers.tbl) {
      const schemaSql = fs.readFileSync(path.join(__dirname, "..", "db", "schema.sql"), "utf8");
      await pool.query(schemaSql);
    }

    const runId = crypto.randomBytes(4).toString("hex");
    const legacyUsername = `ms_legacy_${runId}`;
    const userAName = `ms_user_a_${runId}`;
    const userBName = `ms_user_b_${runId}`;
    const userCName = `ms_user_c_${runId}`;

    const createdUserIds = [];
    const createdTeamIds = [];
    const createdPlayerIds = [];
    let httpServer = null;
    let baseUrl = "";
    let port = 0;

    // ─── Test 1: Idempotent runtime migration & football stat preservation ───
    await t.test("1. initRuntimeTables runs twice without error and preserves legacy football stats", async () => {
      const legacyRow = await database.get(
        `INSERT INTO users (username, password_hash, email, is_verified, mmr, league, wins, losses, singleplayer_highscore, puzzle_best_streak)
         VALUES (?, 'hash', ?, 1, 1450, 'Silver V', 9, 4, 12, 7)
         RETURNING id`,
        [legacyUsername, `${legacyUsername}@test.local`]
      );
      createdUserIds.push(legacyRow.id);

      // Run migration twice consecutively
      await db.initRuntimeTables();
      await db.initRuntimeTables();

      const footballStats = await db.getUserSportStats(database, legacyRow.id, "football");
      assert.equal(footballStats.mmr, 1450);
      assert.equal(footballStats.league, "Silver V");
      assert.equal(footballStats.wins, 9);
      assert.equal(footballStats.losses, 4);
      assert.equal(footballStats.singleplayer_highscore, 12);
      assert.equal(footballStats.puzzle_best_streak, 7);

      // Uninitialized sport returns clean defaults (1000 MMR, Bronze V, 0s)
      const bballStats = await db.getUserSportStats(database, legacyRow.id, "basketball");
      assert.equal(bballStats.mmr, 1000);
      assert.equal(bballStats.league, "Bronze V");
      assert.equal(bballStats.wins, 0);
      assert.equal(bballStats.singleplayer_highscore, 0);
    });

    // Seed small synthetic datasets for both football & basketball
    const fbTeams = [];
    const bbTeams = [];
    const fbTeamNames = [
      "Real Madrid",
      "Barcelona",
      "Chelsea",
      "Arsenal",
    ];
    for (const name of fbTeamNames) {
      let row = await database.get("SELECT id, name FROM teams WHERE sport = 'football' AND name = ?", [name]);
      if (!row) {
        row = await database.get(
          "INSERT INTO teams (sport, name, league) VALUES ('football', ?, 'English Premier League') RETURNING id, name",
          [name]
        );
        createdTeamIds.push(row.id);
      }
      fbTeams.push(row);
    }

    const bbTeamNames = [
      `MS Hoops Alpha ${runId}`,
      `MS Hoops Beta ${runId}`,
      `MS Hoops Gamma ${runId}`,
      `MS Hoops Delta ${runId}`,
    ];
    for (let i = 0; i < bbTeamNames.length; i++) {
      const league = i < 2 ? "Eastern Conference" : "Western Conference";
      const row = await database.get(
        "INSERT INTO teams (sport, name, league) VALUES ('basketball', ?, ?) RETURNING id, name",
        [bbTeamNames[i], league]
      );
      createdTeamIds.push(row.id);
      bbTeams.push(row);
    }

    // Football players (shared pairs + single-team distractors + transfer path)
    const fbPlayers = [];
    const fbSpecs = [
      { name: `MS FB Star1 ${runId}`, mv: 50000000, teams: [0, 1, 2] },
      { name: `MS FB Star2 ${runId}`, mv: 45000000, teams: [0, 1, 3] },
      { name: `MS FB Mid1 ${runId}`, mv: 25000000, teams: [1, 2, 3] },
      { name: `MS FB Mid2 ${runId}`, mv: 15000000, teams: [0, 2, 3] },
      { name: `MS FB Low1 ${runId}`, mv: 5000000, teams: [0] },
      { name: `MS FB Low2 ${runId}`, mv: 4000000, teams: [1] },
      { name: `MS FB Low3 ${runId}`, mv: 3000000, teams: [2] },
      { name: `MS FB Low4 ${runId}`, mv: 2000000, teams: [3] },
    ];
    for (const sp of fbSpecs) {
      const p = await database.get(
        "INSERT INTO players (sport, name, country, position, market_value) VALUES ('football', ?, 'Spain', 'Forward', ?) RETURNING id, name",
        [sp.name, sp.mv]
      );
      createdPlayerIds.push(p.id);
      fbPlayers.push(p);
      for (const tIdx of sp.teams) {
        await database.run(
          "INSERT INTO player_teams (player_id, team_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
          [p.id, fbTeams[tIdx].id]
        );
      }
      if (sp.teams.length >= 3) {
        await database.run(
          "INSERT INTO player_transfers (player_id, from_team_name, to_team_name, transfer_date, season_name) VALUES (?, ?, ?, '2020-01', '2020')",
          [p.id, fbTeams[sp.teams[0]].name, fbTeams[sp.teams[1]].name]
        );
        await database.run(
          "INSERT INTO player_transfers (player_id, from_team_name, to_team_name, transfer_date, season_name) VALUES (?, ?, ?, '2021-01', '2021')",
          [p.id, fbTeams[sp.teams[1]].name, fbTeams[sp.teams[2]].name]
        );
        await database.run(
          "INSERT INTO player_transfers (player_id, from_team_name, to_team_name, transfer_date, season_name) VALUES (?, ?, ?, '2022-01', '2022')",
          [p.id, fbTeams[sp.teams[2]].name, fbTeams[sp.teams[0]].name]
        );
      }
    }

    // Basketball players (shared pairs + distractors + transfer path)
    const bbPlayers = [];
    const bbSpecs = [
      { name: `MS BB Star1 ${runId}`, pop: 9900, teams: [0, 1, 2] },
      { name: `MS BB Star2 ${runId}`, pop: 9800, teams: [0, 1, 3] },
      { name: `MS BB Mid1 ${runId}`, pop: 9400, teams: [1, 2, 3] },
      { name: `MS BB Mid2 ${runId}`, pop: 9200, teams: [0, 2, 3] },
      { name: `MS BB Low1 ${runId}`, pop: 7500, teams: [0, 1] },
      { name: `MS BB Low2 ${runId}`, pop: 7200, teams: [2, 3] },
      { name: `MS BB Low3 ${runId}`, pop: 7100, teams: [2] },
      { name: `MS BB Low4 ${runId}`, pop: 7000, teams: [3] },
    ];
    for (const sp of bbSpecs) {
      const p = await database.get(
        "INSERT INTO players (sport, name, country, position, market_value, popularity_score) VALUES ('basketball', ?, '', 'G', 0, ?) RETURNING id, name",
        [sp.name, sp.pop]
      );
      createdPlayerIds.push(p.id);
      bbPlayers.push(p);
      for (const tIdx of sp.teams) {
        await database.run(
          "INSERT INTO player_teams (player_id, team_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
          [p.id, bbTeams[tIdx].id]
        );
      }
      if (sp.teams.length >= 3) {
        await database.run(
          "INSERT INTO player_transfers (player_id, from_team_name, to_team_name, transfer_date, season_name) VALUES (?, ?, ?, '2020-01', '2020')",
          [p.id, bbTeams[sp.teams[0]].name, bbTeams[sp.teams[1]].name]
        );
        await database.run(
          "INSERT INTO player_transfers (player_id, from_team_name, to_team_name, transfer_date, season_name) VALUES (?, ?, ?, '2021-01', '2021')",
          [p.id, bbTeams[sp.teams[1]].name, bbTeams[sp.teams[2]].name]
        );
        await database.run(
          "INSERT INTO player_transfers (player_id, from_team_name, to_team_name, transfer_date, season_name) VALUES (?, ?, ?, '2022-01', '2022')",
          [p.id, bbTeams[sp.teams[2]].name, bbTeams[sp.teams[0]].name]
        );
      }
    }

    // Create 3 test users for HTTP + Socket tests
    for (const uname of [userAName, userBName, userCName]) {
      const r = await database.get(
        "INSERT INTO users (username, password_hash, email, is_verified) VALUES (?, 'hash', ?, 1) RETURNING id",
        [uname, `${uname}@test.local`]
      );
      createdUserIds.push(r.id);
    }
    const userAId = createdUserIds[1];
    const userBId = createdUserIds[2];
    const userCId = createdUserIds[3];

    const tokenA = jwt.sign({ id: userAId, username: userAName, is_admin: 0 }, TEST_SECRET, { expiresIn: "1h" });
    const tokenB = jwt.sign({ id: userBId, username: userBName, is_admin: 0 }, TEST_SECRET, { expiresIn: "1h" });
    const tokenC = jwt.sign({ id: userCId, username: userCName, is_admin: 0 }, TEST_SECRET, { expiresIn: "1h" });

    // Start real HTTP + Socket.IO server on ephemeral port 0 (warmup disabled for determinism)
    gameRoutes.resetInMemoryStores();
    httpServer = await startServer({ port: 0, warmup: false });
    port = httpServer.address().port;
    baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Build ground-truth sport maps from DB
      const bbTeamIdSet = new Set(bbTeams.map((x) => x.id));
      const bbPlayerIdSet = new Set(bbPlayers.map((x) => x.id));
      const fbTeamRows = await database.all("SELECT id FROM teams WHERE sport = 'football'");
      const fbPlayerRows = await database.all("SELECT id FROM players WHERE sport = 'football'");
      const fbTeamIdSet = new Set(fbTeamRows.map((x) => x.id));
      const fbPlayerIdSet = new Set(fbPlayerRows.map((x) => x.id));

      // ─── Test 2: 200 football + 200 basketball questions + career puzzles zero leakage ───
      await t.test("2. 200 football and 200 basketball questions + career puzzles have zero cross-sport leakage", async () => {
        const diffs = ["easy", "normal", "hard"];
        for (let i = 0; i < 200; i++) {
          const diff = diffs[i % diffs.length];
          const q = await gameRoutes.generateQuestionFromDB("football", diff);
          assert.ok(q, `Football question #${i} (${diff}) should be generated`);
          assert.equal(bbTeamIdSet.has(q.team1.id), false, "Football team1 leaked basketball team");
          assert.equal(bbTeamIdSet.has(q.team2.id), false, "Football team2 leaked basketball team");
          assert.equal(bbPlayerIdSet.has(q.correctAnswer.id), false, "Football answer leaked basketball player");
          for (const opt of q.options) {
            assert.equal(bbPlayerIdSet.has(opt.id), false, "Football option leaked basketball player");
          }
        }

        for (let i = 0; i < 200; i++) {
          const diff = diffs[i % diffs.length];
          const q = await gameRoutes.generateQuestionFromDB("basketball", diff);
          assert.ok(q, `Basketball question #${i} (${diff}) should be generated`);
          assert.equal(fbTeamIdSet.has(q.team1.id), false, "Basketball team1 leaked football team");
          assert.equal(fbTeamIdSet.has(q.team2.id), false, "Basketball team2 leaked football team");
          assert.equal(fbPlayerIdSet.has(q.correctAnswer.id), false, "Basketball answer leaked football player");
          for (const opt of q.options) {
            assert.equal(fbPlayerIdSet.has(opt.id), false, "Basketball option leaked football player");
          }
        }

        // Career puzzle options isolation (both sports)
        for (let i = 0; i < 15; i++) {
          const fbRes = await testFetch(`${baseUrl}/api/game/puzzle/question?sport=football&newSession=1`);
          assert.equal(fbRes.status, 200);
          const fbPuz = await fbRes.json();
          for (const opt of fbPuz.options) {
            assert.equal(bbTeamIdSet.has(opt.id), false, "Football puzzle option leaked basketball team");
          }

          const bbRes = await testFetch(`${baseUrl}/api/game/puzzle/question?sport=basketball&newSession=1`);
          assert.equal(bbRes.status, 200);
          const bbPuz = await bbRes.json();
          for (const opt of bbPuz.options) {
            assert.equal(fbTeamIdSet.has(opt.id), false, "Basketball puzzle option leaked football team");
          }
        }
      });

      // ─── Test 3: Same user solves daily in both sports on same day, cannot record same sport twice ───
      await t.test("3. Daily challenge allows both sports on the same day and prevents duplicate record per sport", async () => {
        const headers = { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" };

        const fbDailyRes = await testFetch(`${baseUrl}/api/game/daily?sport=football`, { headers });
        assert.equal(fbDailyRes.status, 200);
        const fbDaily = await fbDailyRes.json();
        assert.equal(fbDaily.alreadyAttempted, false);

        await testFetch(`${baseUrl}/api/game/daily/start`, {
          method: "POST",
          headers,
          body: JSON.stringify({ questionId: fbDaily.questionId }),
        });

        const fbVerifyRes = await testFetch(`${baseUrl}/api/game/verify-answer`, {
          method: "POST",
          headers,
          body: JSON.stringify({ questionId: fbDaily.questionId, selectedOptionId: fbDaily.options[0].id }),
        });
        assert.equal(fbVerifyRes.status, 200);
        const fbVerify = await fbVerifyRes.json();
        assert.equal(fbVerify.alreadyRecorded, false);

        // Same user, same day, basketball daily should still be open!
        const bbDailyRes = await testFetch(`${baseUrl}/api/game/daily?sport=basketball`, { headers });
        assert.equal(bbDailyRes.status, 200);
        const bbDaily = await bbDailyRes.json();
        assert.equal(bbDaily.alreadyAttempted, false);

        await testFetch(`${baseUrl}/api/game/daily/start`, {
          method: "POST",
          headers,
          body: JSON.stringify({ questionId: bbDaily.questionId }),
        });

        const bbVerifyRes = await testFetch(`${baseUrl}/api/game/verify-answer`, {
          method: "POST",
          headers,
          body: JSON.stringify({ questionId: bbDaily.questionId, selectedOptionId: bbDaily.options[0].id }),
        });
        assert.equal(bbVerifyRes.status, 200);
        const bbVerify = await bbVerifyRes.json();
        assert.equal(bbVerify.alreadyRecorded, false);

        // Re-fetching football daily now shows alreadyAttempted = true
        const fbDailyAgain = await (await testFetch(`${baseUrl}/api/game/daily?sport=football`, { headers })).json();
        assert.equal(fbDailyAgain.alreadyAttempted, true);

        // Direct duplicate insert into same (user_id, sport, date) is blocked by PK
        const dup = await database.get(
          `INSERT INTO user_daily_attempts (user_id, sport, date, result, selected_option_id, seconds_spent)
           VALUES (?, 'football', ?, 'CORRECT', 1, 5)
           ON CONFLICT (user_id, sport, date) DO NOTHING
           RETURNING user_id`,
          [userAId, fbDaily.date]
        );
        assert.equal(dup, undefined);
      });

      // ─── Test 4: Answering a football question with ?sport=basketball writes strictly to football ───
      await t.test("4. verify-answer ignores client ?sport=basketball and writes result to football", async () => {
        const headers = { Authorization: `Bearer ${tokenB}`, "Content-Type": "application/json" };

        const qRes = await testFetch(`${baseUrl}/api/game/singleplayer/question?sport=football&difficulty=easy&newSession=1`, {
          headers,
        });
        assert.equal(qRes.status, 200);
        const q = await qRes.json();

        // Find the true correct player ID in DB for (team1, team2) among options
        const common = await database.all(
          `SELECT p.id FROM players p
           JOIN player_teams pt1 ON p.id = pt1.player_id
           JOIN player_teams pt2 ON p.id = pt2.player_id
           WHERE p.sport = 'football' AND pt1.team_id = ? AND pt2.team_id = ?`,
          [q.team1.id, q.team2.id]
        );
        const commonIds = new Set(common.map((r) => r.id));
        const correctOpt = q.options.find((o) => commonIds.has(o.id));
        assert.ok(correctOpt, "Should find valid football answer option");

        // Attempt to tamper with sport on verify-answer
        const vRes = await testFetch(`${baseUrl}/api/game/verify-answer?sport=basketball`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            questionId: q.questionId,
            selectedOptionId: correctOpt.id,
            sport: "basketball",
          }),
        });
        assert.equal(vRes.status, 200);
        const vData = await vRes.json();
        assert.equal(vData.isCorrect, true);

        const fbStats = await db.getUserSportStats(database, userBId, "football");
        const bbStats = await db.getUserSportStats(database, userBId, "basketball");
        assert.equal(fbStats.singleplayer_highscore, 1);
        assert.equal(bbStats.singleplayer_highscore, 0);
      });

      // ─── Test 5: Socket.IO queues and custom rooms are isolated by sport ───
      await t.test("5. Socket.IO players in different sports never match in queue or join each other's custom room", async () => {
        // Invalid sport must fail handshake
        await assert.rejects(
          () => connectSocketIO(port, { token: tokenA, sport: "xyz" }),
          /Unsupported sport/
        );

        const sockFbA = await connectSocketIO(port, { token: tokenA, sport: "football" });
        const sockBbB = await connectSocketIO(port, { token: tokenB, sport: "basketball" });
        const sockFbC = await connectSocketIO(port, { token: tokenC, sport: "football" });

        try {
          // Different sports join quick match -> must NOT match
          sockFbA.emit("joinQuickMatch");
          sockBbB.emit("joinQuickMatch");
          await new Promise((r) => setTimeout(r, 350));

          const aMatched = sockFbA.received.some((m) => m.event === "matchFound");
          const bMatched = sockBbB.received.some((m) => m.event === "matchFound");
          assert.equal(aMatched, false, "Football player should not match basketball player");
          assert.equal(bMatched, false, "Basketball player should not match football player");

          sockFbA.emit("leaveQueue");
          sockBbB.emit("leaveQueue");
          await new Promise((r) => setTimeout(r, 100));

          // Football creates custom room -> Basketball cannot join it
          const createdPromise = sockFbA.waitFor("customRoomCreated");
          sockFbA.emit("createCustomRoom", {
            gameMode: "classic",
            regionFilter: "all",
            difficulty: "all",
            targetScore: 3,
            timeLimit: 30,
          });
          const created = await createdPromise;
          assert.ok(created.roomCode);

          const errPromise = sockBbB.waitFor("matchmakingError");
          sockBbB.emit("joinCustomRoom", { roomCode: created.roomCode });
          const errMsg = await errPromise;
          assert.match(errMsg, /Invalid room code/i);

          // Another Football player CAN join the football custom room
          const matchPromiseA = sockFbA.waitFor("matchFound");
          const matchPromiseC = sockFbC.waitFor("matchFound");
          sockFbC.emit("joinCustomRoom", { roomCode: created.roomCode });
          const [mA, mC] = await Promise.all([matchPromiseA, matchPromiseC]);
          assert.equal(mA.roomId, mC.roomId);
        } finally {
          await Promise.all([sockFbA.close(), sockBbB.close(), sockFbC.close()]);
        }
      });

      // ─── Test 6: Default football, invalid sport=xyz & sport[]=a return 400 ───
      await t.test("6. Omitting sport defaults to football; invalid/array/disabled sport returns 400", async () => {
        const authHeader = { Authorization: `Bearer ${tokenA}` };

        const defaultRes = await testFetch(`${baseUrl}/api/auth/leaderboard`);
        assert.equal(defaultRes.status, 200);

        const defaultMe = await testFetch(`${baseUrl}/api/auth/me`, { headers: authHeader });
        assert.equal(defaultMe.status, 200);

        const endpoints = [
          "/api/game/singleplayer/question",
          "/api/game/daily",
          "/api/game/daily/archive",
          "/api/game/daily/history",
          "/api/game/puzzle/question",
          "/api/auth/leaderboard",
          "/api/auth/me",
        ];

        for (const ep of endpoints) {
          const badXyz = await testFetch(`${baseUrl}${ep}?sport=xyz`, { headers: authHeader });
          assert.equal(badXyz.status, 400, `${ep}?sport=xyz should return 400`);
          const xyzBody = await badXyz.json();
          assert.equal(xyzBody.error, "Unsupported sport.");

          const badArr = await testFetch(`${baseUrl}${ep}?sport[]=a`, { headers: authHeader });
          assert.equal(badArr.status, 400, `${ep}?sport[]=a should return 400`);
          const arrBody = await badArr.json();
          assert.equal(arrBody.error, "Unsupported sport.");
        }

        // Disabled sport returns 400
        process.env.ENABLED_SPORTS = "football";
        const disabledRes = await testFetch(`${baseUrl}/api/game/singleplayer/question?sport=basketball`);
        assert.equal(disabledRes.status, 400);
        process.env.ENABLED_SPORTS = "football,basketball";
      });

      // ─── Test 7: Registering via /api/auth/register creates default football row in user_sport_stats ───
      await t.test("7. /api/auth/register initializes a football row in user_sport_stats", async () => {
        const regUsername = `ms_reg_${runId}`;
        const regRes = await testFetch(`${baseUrl}/api/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: regUsername,
            password: `RegTest_${runId}!A1`,
          }),
        });
        assert.equal(regRes.status, 201);

        const regUser = await database.get("SELECT id FROM users WHERE username = ?", [regUsername]);
        assert.ok(regUser && regUser.id, "Registered user should exist in users table");
        createdUserIds.push(regUser.id);

        const statsRow = await database.get(
          "SELECT user_id, sport, mmr, league, wins, losses, singleplayer_highscore, puzzle_best_streak FROM user_sport_stats WHERE user_id = ? AND sport = 'football'",
          [regUser.id]
        );
        assert.ok(statsRow, "Registered user should immediately have a football row in user_sport_stats");
        assert.equal(statsRow.sport, "football");
        assert.equal(statsRow.mmr, 1000);
        assert.equal(statsRow.league, "Bronze V");
        assert.equal(statsRow.wins, 0);
        assert.equal(statsRow.losses, 0);
        assert.equal(statsRow.singleplayer_highscore, 0);
        assert.equal(statsRow.puzzle_best_streak, 0);
      });
    } finally {
      // Tear down server, fixture rows, and sport registry cleanly
      if (httpServer) {
        io.close();
        await new Promise((r) => httpServer.close(r));
      }

      const today = new Date().toLocaleDateString("en-CA");
      await database.run("DELETE FROM daily_challenges WHERE sport = 'basketball' AND date = ?", [today]);
      if (createdPlayerIds.length > 0) {
        const ph = createdPlayerIds.map(() => "?").join(",");
        await database.run(`DELETE FROM daily_challenges WHERE player_id IN (${ph})`, createdPlayerIds);
      }
      if (createdTeamIds.length > 0) {
        const ph = createdTeamIds.map(() => "?").join(",");
        await database.run(
          `DELETE FROM daily_challenges WHERE team1_id IN (${ph}) OR team2_id IN (${ph})`,
          [...createdTeamIds, ...createdTeamIds]
        );
      }
      if (createdUserIds.length > 0) {
        const ph = createdUserIds.map(() => "?").join(",");
        await database.run(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
      }
      if (createdPlayerIds.length > 0) {
        const ph = createdPlayerIds.map(() => "?").join(",");
        await database.run(`DELETE FROM players WHERE id IN (${ph})`, createdPlayerIds);
      }
      if (createdTeamIds.length > 0) {
        const ph = createdTeamIds.map(() => "?").join(",");
        await database.run(`DELETE FROM teams WHERE id IN (${ph})`, createdTeamIds);
      }

      gameRoutes.resetInMemoryStores();
      sports.unregisterSport("basketball");
      if (prevEnabledSports === undefined) delete process.env.ENABLED_SPORTS;
      else process.env.ENABLED_SPORTS = prevEnabledSports;

      await db.closePool();
    }
  }
);
