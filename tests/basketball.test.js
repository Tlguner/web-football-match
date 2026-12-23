const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");

const sports = require("../db/sports");
const { parseCsv, importSportFromDir } = require("../scripts/import_sport");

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
    "X-Forwarded-For": `10.98.${octet3}.${octet4}`,
  };
  return fetch(url, { ...options, headers });
}

/**
 * Lightweight Socket.IO v4 WebSocket client built on `ws`.
 * Waits for the server's initial `allTeams` event (5s timeout) before resolving,
 * ensuring the server has finished async connection setup and registered all listeners.
 */
function connectSocketIO(port, authPayload) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    const listeners = new Map();
    const received = [];
    let settled = false;
    let readyTimeout = null;

    const clearReadyTimer = () => {
      if (readyTimeout) {
        clearTimeout(readyTimeout);
        readyTimeout = null;
      }
    };

    const client = {
      ws,
      received,
      clearReceived() {
        received.length = 0;
      },
      emit(event, ...args) {
        ws.send(`42${JSON.stringify([event, ...args])}`);
      },
      on(event, fn) {
        if (!listeners.has(event)) listeners.set(event, []);
        listeners.get(event).push(fn);
      },
      waitFor(event, timeoutMs = 2500) {
        const idx = received.findIndex((m) => m.event === event);
        if (idx !== -1) {
          const [found] = received.splice(idx, 1);
          return Promise.resolve(found.args[0]);
        }
        return new Promise((res, rej) => {
          const handler = (data) => {
            clearTimeout(t);
            const arr = listeners.get(event);
            if (arr) {
              const i = arr.indexOf(handler);
              if (i !== -1) arr.splice(i, 1);
            }
            const rIdx = received.findIndex((m) => m.event === event && m.args[0] === data);
            if (rIdx !== -1) received.splice(rIdx, 1);
            res(data);
          };
          const t = setTimeout(() => {
            const arr = listeners.get(event);
            if (arr) {
              const i = arr.indexOf(handler);
              if (i !== -1) arr.splice(i, 1);
            }
            rej(new Error(`Timeout waiting for socket event "${event}"`));
          }, timeoutMs);
          client.on(event, handler);
        });
      },
      close() {
        return new Promise((res) => {
          clearReadyTimer();
          if (ws.readyState === WebSocket.CLOSED) return res();
          ws.once("close", () => res());
          ws.close();
        });
      },
    };

    ws.on("message", (raw) => {
      const msg = raw.toString();
      if (msg === "2") {
        ws.send("3");
        return;
      }
      if (msg.startsWith("0")) {
        ws.send(`40${JSON.stringify(authPayload || {})}`);
        return;
      }
      if (msg.startsWith("40")) {
        if (!settled && !readyTimeout) {
          readyTimeout = setTimeout(() => {
            if (!settled) {
              settled = true;
              ws.close();
              reject(new Error('Timeout waiting for initial "allTeams" event'));
            }
          }, 5000);
        }
        return;
      }
      if (msg.startsWith("44")) {
        if (!settled) {
          settled = true;
          clearReadyTimer();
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
          if (event === "allTeams" && !settled) {
            settled = true;
            clearReadyTimer();
            resolve(client);
          }
          const fns = (listeners.get(event) || []).slice();
          fns.forEach((fn) => fn(...args));
        } catch {}
      }
    });

    ws.on("error", (err) => {
      if (!settled) {
        settled = true;
        clearReadyTimer();
        reject(err);
      }
    });

    ws.on("close", () => {
      if (!settled) {
        settled = true;
        clearReadyTimer();
        reject(new Error("WebSocket closed before receiving initial allTeams event"));
      }
    });
  });
}

// ─── Pure unit tests (run everywhere, zero DB connection) ────────────────────
test("Basketball config, journeyman damage cap, base-name helper, and CSV parser unit checks", () => {
  const prev = process.env.ENABLED_SPORTS;
  try {
    delete process.env.ENABLED_SPORTS;
    assert.deepEqual(sports.getEnabledSports(), ["football"]);
    assert.throws(() => sports.parseSport("basketball"), /Unsupported sport/);

    process.env.ENABLED_SPORTS = "football,basketball";
    assert.equal(sports.parseSport("basketball"), "basketball");

    const cfg = sports.getSport("basketball");
    assert.equal(cfg.scoreColumn, "popularity_score");
    assert.equal(cfg.teamMatch, "exact");
    assert.equal(cfg.noRepeatPlayers, true);
    assert.equal(cfg.preferMultiTeamAnswer, false);

    // Journeyman cap: 8+ teams capped at 600 damage
    const rawBench = sports.calculateDamageForSport("basketball", 5000, 3);
    assert.equal(rawBench.damage, 1500);
    const journeymanBench = sports.calculateDamageForSport("basketball", 5000, 8);
    assert.ok(journeymanBench.damage <= 600, `Expected <= 600, got ${journeymanBench.damage}`);
    assert.equal(journeymanBench.damage, 600);

    // Superstar already below 600 stays 400 even with 8+ teams
    const journeymanSuperstar = sports.calculateDamageForSport("basketball", 9950, 9);
    assert.equal(journeymanSuperstar.damage, 400);

    // Football has no journeyman cap
    const fbJourneyman = sports.calculateDamageForSport("football", 1000000, 12);
    assert.equal(fbJourneyman.damage, 1500);

    // Parenthesized year stripping
    assert.equal(sports.stripDisambiguationYear("Patrick Ewing (1962)"), "patrick ewing");
    assert.equal(sports.stripDisambiguationYear("Patrick Ewing (1984)"), "patrick ewing");
    assert.equal(sports.stripDisambiguationYear("LeBron James"), "lebron james");

    // RFC-4180 CSV parser check
    const parsed = parseCsv('\uFEFFa,b\r\n1,"hello, ""world"""\r\n2,plain\r\n');
    assert.deepEqual(parsed, [
      { a: "1", b: 'hello, "world"' },
      { a: "2", b: "plain" },
    ]);
  } finally {
    if (prev === undefined) delete process.env.ENABLED_SPORTS;
    else process.env.ENABLED_SPORTS = prev;
  }
});

// ─── PostgreSQL integration suite ────────────────────────────────────────────
test(
  "Basketball server rules & importer PostgreSQL integration suite",
  {
    skip: !CAN_RUN_DB_TESTS
      ? "DATABASE_URL must be set with DATABASE_SSL=disable; skipping PostgreSQL basketball tests."
      : false,
  },
  async (t) => {
    const db = require("../db/db");
    const gameRoutes = require("../db/gameRoutes");
    const { io, startServer } = require("../server");

    const prevEnabledSports = process.env.ENABLED_SPORTS;
    process.env.ENABLED_SPORTS = "football,basketball";

    const pool = db.getPool();
    const database = await db.getDB();

    const hasUsers = await database.get("SELECT to_regclass('public.users') AS tbl");
    if (!hasUsers || !hasUsers.tbl) {
      const schemaSql = fs.readFileSync(path.join(__dirname, "..", "db", "schema.sql"), "utf8");
      await pool.query(schemaSql);
    }
    await db.initRuntimeTables();

    const runId = crypto.randomBytes(4).toString("hex");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `crossteam-bb-${runId}-`));
    const createdUserIds = [];
    const createdTeamIds = [];
    const createdPlayerIds = [];
    const importTestSport = `bbimp_${runId}`;
    let importedDirectlyIntoBasketball = false;
    let httpServer = null;
    let port = 0;
    let baseUrl = "";

    const existingBbTeams = await database.get(
      "SELECT COUNT(*)::int AS cnt FROM teams WHERE sport = 'basketball'"
    );
    const hasPreloadedBasketball = (existingBbTeams ? existingBbTeams.cnt : 0) > 0;

    // Seed a small football anchor row so we can assert football is never mutated
    let fbAnchorTeam = await database.get(
      "SELECT id FROM teams WHERE sport = 'football' AND name = ?",
      [`BB Test FB Anchor ${runId}`]
    );
    if (!fbAnchorTeam) {
      fbAnchorTeam = await database.get(
        "INSERT INTO teams (sport, name, league) VALUES ('football', ?, 'English Premier League') RETURNING id",
        [`BB Test FB Anchor ${runId}`]
      );
      createdTeamIds.push(fbAnchorTeam.id);
    }
    const fbAnchorPlayer = await database.get(
      "INSERT INTO players (sport, name, country, position, market_value) VALUES ('football', ?, 'England', 'Midfielder', 10000000) RETURNING id",
      [`BB Test FB Player ${runId}`]
    );
    createdPlayerIds.push(fbAnchorPlayer.id);
    await database.run(
      "INSERT INTO player_teams (player_id, team_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
      [fbAnchorPlayer.id, fbAnchorTeam.id]
    );

    const fixtureTeams = [
      { ext: "BRK", name: "Brooklyn Nets", league: "Eastern Conference" },
      { ext: "CHO", name: "Charlotte Hornets", league: "Eastern Conference" },
      { ext: "BOS", name: "Boston Celtics", league: "Eastern Conference" },
      { ext: "MIA", name: "Miami Heat", league: "Eastern Conference" },
      { ext: "LAL", name: "Los Angeles Lakers", league: "Western Conference" },
      { ext: "DAL", name: "Dallas Mavericks", league: "Western Conference" },
      { ext: "DEN", name: "Denver Nuggets", league: "Western Conference" },
      { ext: "GSW", name: "Golden State Warriors", league: "Western Conference" },
    ];

    const twinBase = `Test Twin ${runId}`;
    const twin1962Name = `${twinBase} (1962)`;
    const twin1984Name = `${twinBase} (1984)`;
    const secondAnswerName = `Test AllStar ${runId}`;
    const journeymanName = `Test Journeyman ${runId}`;
    const hornetPlayerName = `Test Hornet ${runId}`;

    const fixturePlayers = [
      { ext: `p_twin1_${runId}`, name: twin1962Name, pos: "C", pop: 9920, teams: ["BRK", "LAL", "BOS"] },
      { ext: `p_twin2_${runId}`, name: twin1984Name, pos: "F", pop: 9850, teams: ["BRK"] },
      { ext: `p_star2_${runId}`, name: secondAnswerName, pos: "G", pop: 9800, teams: ["BRK", "LAL", "MIA"] },
      { ext: `p_horn_${runId}`, name: hornetPlayerName, pos: "G", pop: 9600, teams: ["CHO", "LAL", "DAL"] },
      {
        ext: `p_jman_${runId}`,
        name: journeymanName,
        pos: "G",
        pop: 5000,
        teams: ["BRK", "CHO", "BOS", "MIA", "LAL", "DAL", "DEN", "GSW"],
      },
      { ext: `p_mid1_${runId}`, name: `Test Mid1 ${runId}`, pos: "F", pop: 9400, teams: ["BOS", "DAL", "DEN"] },
      { ext: `p_mid2_${runId}`, name: `Test Mid2 ${runId}`, pos: "F", pop: 9200, teams: ["MIA", "GSW", "BOS"] },
      { ext: `p_low1_${runId}`, name: `Test Low1 ${runId}`, pos: "C", pop: 7500, teams: ["DEN", "GSW"] },
      { ext: `p_low2_${runId}`, name: `Test Low2 ${runId}`, pos: "G", pop: 7200, teams: ["DAL", "MIA"] },
      { ext: `p_low3_${runId}`, name: `Test Low3 ${runId}`, pos: "F", pop: 7100, teams: ["CHO"] },
    ];

    function writeCsvFixtureDir(targetSport) {
      const teamsLines = ["sport,external_id,name,league"];
      for (const tm of fixtureTeams) {
        teamsLines.push(`${targetSport},${tm.ext},${tm.name},${tm.league}`);
      }
      fs.writeFileSync(path.join(tmpDir, "teams.csv"), teamsLines.join("\n") + "\n", "utf8");

      const playerLines = ["sport,external_id,name,position,birth_date,fame_rank,popularity_score,team_count"];
      const ptLines = ["player_external_id,team_external_id,games,first_season,last_season"];
      const trLines = ["player_external_id,step,from_team_external_id,to_team_external_id,season"];

      fixturePlayers.forEach((p, idx) => {
        playerLines.push(`${targetSport},${p.ext},${p.name},${p.pos},1990-01-01,${idx + 1},${p.pop},${p.teams.length}`);
        p.teams.forEach((tCode, stepIdx) => {
          ptLines.push(`${p.ext},${tCode},50,2020,2021`);
          const fromCode = stepIdx === 0 ? "" : p.teams[stepIdx - 1];
          trLines.push(`${p.ext},${stepIdx},${fromCode},${tCode},${2020 + stepIdx}`);
        });
      });

      fs.writeFileSync(path.join(tmpDir, "players.csv"), playerLines.join("\n") + "\n", "utf8");
      fs.writeFileSync(path.join(tmpDir, "player_teams.csv"), ptLines.join("\n") + "\n", "utf8");
      fs.writeFileSync(path.join(tmpDir, "player_transfers.csv"), trLines.join("\n") + "\n", "utf8");
    }

    async function getSportCounts(sportKey) {
      const tCnt = await database.get("SELECT COUNT(*)::int AS c FROM teams WHERE sport = ?", [sportKey]);
      const pCnt = await database.get("SELECT COUNT(*)::int AS c FROM players WHERE sport = ?", [sportKey]);
      const ptCnt = await database.get(
        "SELECT COUNT(*)::int AS c FROM player_teams pt JOIN players p ON p.id = pt.player_id WHERE p.sport = ?",
        [sportKey]
      );
      const trCnt = await database.get(
        "SELECT COUNT(*)::int AS c FROM player_transfers tr JOIN players p ON p.id = tr.player_id WHERE p.sport = ?",
        [sportKey]
      );
      return {
        teams: tCnt.c,
        players: pCnt.c,
        playerTeams: ptCnt.c,
        transfers: trCnt.c,
      };
    }

    try {
      // ─── Test 1: Importer idempotency & football untouched ───
      await t.test("1. Running import_sport twice produces identical row counts and leaves football untouched", async () => {
        const targetSport = hasPreloadedBasketball ? importTestSport : "basketball";
        if (hasPreloadedBasketball) {
          sports.registerSport(importTestSport, { ...sports.getSport("basketball"), key: importTestSport });
        } else {
          importedDirectlyIntoBasketball = true;
        }

        writeCsvFixtureDir(targetSport);

        const fbBefore = await getSportCounts("football");
        const bbBefore = hasPreloadedBasketball ? await getSportCounts("basketball") : null;

        await importSportFromDir({ sport: targetSport, dir: tmpDir, replace: false, pool });
        const afterFirst = await getSportCounts(targetSport);
        assert.equal(afterFirst.teams, fixtureTeams.length);
        assert.equal(afterFirst.players, fixturePlayers.length);

        // Run a second time: counts must remain identical
        await importSportFromDir({ sport: targetSport, dir: tmpDir, replace: false, pool });
        const afterSecond = await getSportCounts(targetSport);
        assert.deepEqual(afterSecond, afterFirst);

        // Football must be 100% untouched
        const fbAfter = await getSportCounts("football");
        assert.deepEqual(fbAfter, fbBefore);

        if (hasPreloadedBasketball) {
          const bbAfter = await getSportCounts("basketball");
          assert.deepEqual(bbAfter, bbBefore);
        }

        // Verify imported schema fields: market_value=0, country='', full team names & YYYY-XX transfer_date
        const samplePlayer = await database.get(
          "SELECT id, market_value, country, popularity_score FROM players WHERE sport = ? AND external_id = ?",
          [targetSport, fixturePlayers[0].ext]
        );
        assert.equal(Number(samplePlayer.market_value), 0);
        assert.equal(samplePlayer.country, "");
        assert.equal(Number(samplePlayer.popularity_score), 9920);

        const sampleTransfers = await database.all(
          "SELECT from_team_name, to_team_name, transfer_date, season_name FROM player_transfers WHERE player_id = ? ORDER BY transfer_date ASC",
          [samplePlayer.id]
        );
        assert.equal(sampleTransfers.length, 3);
        assert.equal(sampleTransfers[0].from_team_name, "");
        assert.equal(sampleTransfers[0].to_team_name, "Brooklyn Nets");
        assert.equal(sampleTransfers[0].transfer_date, "2020-00");
        assert.equal(sampleTransfers[1].from_team_name, "Brooklyn Nets");
        assert.equal(sampleTransfers[1].to_team_name, "Los Angeles Lakers");
        assert.equal(sampleTransfers[1].transfer_date, "2021-01");
      });

      // ─── Test 1b: Importer --replace aborts before DB mutation on sport mismatch or empty CSV ───
      await t.test("1b. import_sport with --replace rejects mismatched CSV sport or empty CSV without deleting existing data", async () => {
        const targetSport = hasPreloadedBasketball ? importTestSport : "basketball";
        const fbBefore = await getSportCounts("football");
        const targetBefore = await getSportCounts(targetSport);

        // Case A: CSV contains basketball/targetSport rows, but --sport football --replace is passed
        writeCsvFixtureDir(targetSport);
        await assert.rejects(
          () => importSportFromDir({ sport: "football", dir: tmpDir, replace: true, pool }),
          /Validation failed:.*expected "football"/i
        );
        assert.deepEqual(await getSportCounts("football"), fbBefore, "Football rows must not be deleted on sport mismatch");
        assert.deepEqual(await getSportCounts(targetSport), targetBefore, "Target sport rows must not be altered on sport mismatch");

        // Case B: One of the 4 CSVs is empty, called with --replace
        const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), `crossteam-empty-${runId}-`));
        try {
          fs.copyFileSync(path.join(tmpDir, "teams.csv"), path.join(emptyDir, "teams.csv"));
          fs.copyFileSync(path.join(tmpDir, "players.csv"), path.join(emptyDir, "players.csv"));
          fs.copyFileSync(path.join(tmpDir, "player_teams.csv"), path.join(emptyDir, "player_teams.csv"));
          fs.writeFileSync(
            path.join(emptyDir, "player_transfers.csv"),
            "player_external_id,step,from_team_external_id,to_team_external_id,season\n",
            "utf8"
          );

          await assert.rejects(
            () => importSportFromDir({ sport: targetSport, dir: emptyDir, replace: true, pool }),
            /Validation failed:.*player_transfers\.csv is empty/i
          );
          assert.deepEqual(await getSportCounts(targetSport), targetBefore, "Existing sport rows must not be deleted when a CSV is empty");
          assert.deepEqual(await getSportCounts("football"), fbBefore, "Football rows must remain intact when a CSV is empty");
        } finally {
          fs.rmSync(emptyDir, { recursive: true, force: true });
        }
      });

      // If basketball was preloaded, seed only our uniquely-named fixture players onto existing/created basketball teams
      if (hasPreloadedBasketball) {
        const bbTeamByExt = new Map();
        for (const tm of fixtureTeams) {
          let row = await database.get(
            "SELECT id, name FROM teams WHERE sport = 'basketball' AND name = ?",
            [tm.name]
          );
          if (!row) {
            row = await database.get(
              "INSERT INTO teams (sport, external_id, name, league) VALUES ('basketball', ?, ?, ?) RETURNING id, name",
              [`${tm.ext}_${runId}`, tm.name, tm.league]
            );
            createdTeamIds.push(row.id);
          }
          bbTeamByExt.set(tm.ext, row);
        }
        for (const p of fixturePlayers) {
          const row = await database.get(
            "INSERT INTO players (sport, external_id, name, position, country, market_value, popularity_score) VALUES ('basketball', ?, ?, ?, '', 0, ?) RETURNING id",
            [p.ext, p.name, p.pos, p.pop]
          );
          createdPlayerIds.push(row.id);
          for (const tExt of p.teams) {
            await database.run(
              "INSERT INTO player_teams (player_id, team_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
              [row.id, bbTeamByExt.get(tExt).id]
            );
          }
        }
      } else {
        // Track all rows imported into basketball so finally cleans them cleanly
        const impTeams = await database.all("SELECT id FROM teams WHERE sport = 'basketball'");
        impTeams.forEach((r) => createdTeamIds.push(r.id));
        const impPlayers = await database.all("SELECT id FROM players WHERE sport = 'basketball'");
        impPlayers.forEach((r) => createdPlayerIds.push(r.id));
      }

      // Create two test users for Socket.IO + HTTP tests
      const user1Name = `bb_u1_${runId}`;
      const user2Name = `bb_u2_${runId}`;
      const u1 = await database.get(
        "INSERT INTO users (username, password_hash, email, is_verified) VALUES (?, 'hash', ?, 1) RETURNING id",
        [user1Name, `${user1Name}@test.local`]
      );
      const u2 = await database.get(
        "INSERT INTO users (username, password_hash, email, is_verified) VALUES (?, 'hash', ?, 1) RETURNING id",
        [user2Name, `${user2Name}@test.local`]
      );
      createdUserIds.push(u1.id, u2.id);

      const token1 = jwt.sign({ id: u1.id, username: user1Name, is_admin: 0 }, TEST_SECRET, { expiresIn: "1h" });
      const token2 = jwt.sign({ id: u2.id, username: user2Name, is_admin: 0 }, TEST_SECRET, { expiresIn: "1h" });

      gameRoutes.resetInMemoryStores();
      httpServer = await startServer({ port: 0, warmup: false });
      port = httpServer.address().port;
      baseUrl = `http://127.0.0.1:${port}`;

      // ─── Test 2: Exact team match ("nets" does NOT return Hornets; submitTeam rejects unknown team) ───
      await t.test('2. Exact team match: "nets" does not match Charlotte Hornets and submitTeam rejects unknown team', async () => {
        const partialRes = await db.getMatchingPlayers("nets", "Los Angeles Lakers", "basketball");
        assert.equal(partialRes.length, 0, '"nets" must not match Brooklyn Nets or Charlotte Hornets');

        const exactRes = await db.getMatchingPlayers("Brooklyn Nets", "Los Angeles Lakers", "basketball");
        assert.ok(exactRes.some((p) => p.name === twin1962Name));
        assert.ok(!exactRes.some((p) => p.name === hornetPlayerName), "Charlotte Hornets player must not leak into Brooklyn Nets");

        const s1 = await connectSocketIO(port, { token: token1, sport: "basketball" });
        const s2 = await connectSocketIO(port, { token: token2, sport: "basketball" });
        try {
          const createdP = s1.waitFor("customRoomCreated");
          s1.emit("createCustomRoom", {
            gameMode: "classic",
            regionFilter: "all",
            difficulty: "all",
            targetScore: 2,
            timeLimit: 30,
          });
          const created = await createdP;

          const m1 = s1.waitFor("matchFound");
          const m2 = s2.waitFor("matchFound");
          s2.emit("joinCustomRoom", { roomCode: created.roomCode });
          await Promise.all([m1, m2]);

          s1.clearReceived();
          const errP = s1.waitFor("matchmakingError");
          s1.emit("submitTeam", "nets");
          const errMsg = await errP;
          assert.match(errMsg, /Unknown team/i);

          await new Promise((r) => setTimeout(r, 150));
          const locked = s1.received.some((m) => m.event === "pendingTeamsUpdated");
          assert.equal(locked, false, "Unknown team must not lock selection");
        } finally {
          await Promise.all([s1.close(), s2.close()]);
        }
      });

      // ─── Test 2b: Single player firing two different submitTeam calls back-to-back only locks one team ───
      await t.test("2b. Back-to-back submitTeam calls from the same player do not start a round or double-lock", async () => {
        const s1 = await connectSocketIO(port, { token: token1, sport: "basketball" });
        const s2 = await connectSocketIO(port, { token: token2, sport: "basketball" });
        try {
          const createdP = s1.waitFor("customRoomCreated");
          s1.emit("createCustomRoom", {
            gameMode: "classic",
            regionFilter: "all",
            difficulty: "all",
            targetScore: 2,
            timeLimit: 30,
          });
          const created = await createdP;

          const m1 = s1.waitFor("matchFound");
          const m2 = s2.waitFor("matchFound");
          s2.emit("joinCustomRoom", { roomCode: created.roomCode });
          await Promise.all([m1, m2]);

          s1.clearReceived();
          s2.clearReceived();

          // Fire two different valid basketball teams immediately without waiting
          s1.emit("submitTeam", "Brooklyn Nets");
          s1.emit("submitTeam", "Los Angeles Lakers");

          const firstLock = await s1.waitFor("pendingTeamsUpdated");
          assert.equal(firstLock.length, 1, "Only a single team lock should be accepted for player 1");

          await new Promise((r) => setTimeout(r, 300));
          const roundStarted = s1.received.some((m) => m.event === "roundStarted");
          assert.equal(roundStarted, false, "Round must not start from a single player's double submitTeam");

          const extraLocks = s1.received.filter((m) => m.event === "pendingTeamsUpdated");
          assert.equal(extraLocks.length, 0, "Second rapid submitTeam from the same player must be ignored");
        } finally {
          await Promise.all([s1.close(), s2.close()]);
        }
      });

      // ─── Test 3: No-repeat players, parenthesized base-name acceptance, and rematch reset ───
      await t.test("3. Used player cannot be reused in same match, base-name without year works, and rematch resets used players", async () => {
        const s1 = await connectSocketIO(port, { token: token1, sport: "basketball" });
        const s2 = await connectSocketIO(port, { token: token2, sport: "basketball" });
        try {
          const createdP = s1.waitFor("customRoomCreated");
          s1.emit("createCustomRoom", {
            gameMode: "classic",
            regionFilter: "all",
            difficulty: "all",
            targetScore: 2,
            timeLimit: 30,
          });
          const created = await createdP;

          const m1 = s1.waitFor("matchFound");
          const m2 = s2.waitFor("matchFound");
          s2.emit("joinCustomRoom", { roomCode: created.roomCode });
          await Promise.all([m1, m2]);

          // Round 1: submit Brooklyn Nets & Los Angeles Lakers
          const r1Start = s1.waitFor("roundStarted");
          s1.emit("submitTeam", "Brooklyn Nets");
          s2.emit("submitTeam", "Los Angeles Lakers");
          await r1Start;

          // Guess base name WITHOUT (1962) -> must be accepted as twin1962Name
          const r1Over = s1.waitFor("roundOver");
          s1.emit("submitGuess", twinBase);
          const over1 = await r1Over;
          assert.equal(over1.reason, "win");
          assert.equal(over1.answer, twin1962Name);
          assert.equal(Number(over1.playerDetails.popularity_score), 9920);
          assert.equal(Number(over1.playerDetails.market_value), 0);

          // Round 2: same teams -> guessing twin1962Name (or twinBase) must be rejected as already used
          s1.clearReceived();
          s2.clearReceived();
          const r2Start = s1.waitFor("roundStarted");
          s1.emit("submitTeam", "Brooklyn Nets");
          s2.emit("submitTeam", "Los Angeles Lakers");
          await r2Start;

          const usedP = s1.waitFor("playerAlreadyUsed");
          s1.emit("submitGuess", twinBase);
          const usedData = await usedP;
          assert.equal(usedData.playerName, twin1962Name);

          // Guess a different valid unused player -> wins match (targetScore = 2)
          const r2Over = s1.waitFor("roundOver");
          s1.emit("submitGuess", secondAnswerName);
          const over2 = await r2Over;
          assert.equal(over2.isMatchWon, true);

          // Rematch -> resets usedPlayerIds
          const rematch1 = s1.waitFor("rematchStarted");
          const rematch2 = s2.waitFor("rematchStarted");
          s1.emit("requestRematch");
          s2.emit("requestRematch");
          await Promise.all([rematch1, rematch2]);

          // Rematch Round 1: twinBase must be accepted again!
          s1.clearReceived();
          s2.clearReceived();
          const r3Start = s1.waitFor("roundStarted");
          s1.emit("submitTeam", "Brooklyn Nets");
          s2.emit("submitTeam", "Los Angeles Lakers");
          await r3Start;

          const r3Over = s1.waitFor("roundOver");
          s1.emit("submitGuess", twinBase);
          const over3 = await r3Over;
          assert.equal(over3.reason, "win");
          assert.equal(over3.answer, twin1962Name);
        } finally {
          await Promise.all([s1.close(), s2.close()]);
        }
      });

      // ─── Test 4: Journeyman damage cap (8-team player <= 600 in Survival) ───
      await t.test("4. Survival damage for an 8-team journeyman player does not exceed 600", async () => {
        const s1 = await connectSocketIO(port, { token: token1, sport: "basketball" });
        const s2 = await connectSocketIO(port, { token: token2, sport: "basketball" });
        try {
          const createdP = s1.waitFor("customRoomCreated");
          s1.emit("createCustomRoom", {
            gameMode: "survival",
            regionFilter: "all",
            difficulty: "all",
            startingHP: 5000,
            timeLimit: 30,
          });
          const created = await createdP;

          const m1 = s1.waitFor("matchFound");
          const m2 = s2.waitFor("matchFound");
          s2.emit("joinCustomRoom", { roomCode: created.roomCode });
          await Promise.all([m1, m2]);

          const rStart = s1.waitFor("roundStarted");
          s1.emit("submitTeam", "Brooklyn Nets");
          s2.emit("submitTeam", "Los Angeles Lakers");
          await rStart;

          const rOver = s1.waitFor("roundOver");
          s1.emit("submitGuess", journeymanName);
          const over = await rOver;
          assert.equal(over.reason, "win");
          assert.equal(over.answer, journeymanName);
          assert.ok(over.damageDealt <= 600, `Expected journeyman damage <= 600, got ${over.damageDealt}`);
          assert.equal(over.damageDealt, 600);
        } finally {
          await Promise.all([s1.close(), s2.close()]);
        }
      });

      // ─── Test 5: Conference filter (Eastern Conference rejects Western Conference team) ───
      await t.test("5. Custom room conference filter allows Eastern Conference and rejects Western Conference", async () => {
        const s1 = await connectSocketIO(port, { token: token1, sport: "basketball" });
        const s2 = await connectSocketIO(port, { token: token2, sport: "basketball" });
        try {
          const createdP = s1.waitFor("customRoomCreated");
          s1.emit("createCustomRoom", {
            gameMode: "classic",
            regionFilter: "east",
            difficulty: "all",
            targetScore: 2,
            timeLimit: 30,
          });
          const created = await createdP;

          const m1 = s1.waitFor("matchFound");
          const m2 = s2.waitFor("matchFound");
          s2.emit("joinCustomRoom", { roomCode: created.roomCode });
          await Promise.all([m1, m2]);

          s1.clearReceived();
          const errP = s1.waitFor("matchmakingError");
          s1.emit("submitTeam", "Los Angeles Lakers");
          const errMsg = await errP;
          assert.match(errMsg, /Eastern Conference/i);

          const lockedP = s1.waitFor("pendingTeamsUpdated");
          s1.emit("submitTeam", "Boston Celtics");
          const lockedNames = await lockedP;
          assert.equal(lockedNames.length, 1);
        } finally {
          await Promise.all([s1.close(), s2.close()]);
        }
      });

      // ─── Test 6: 50 questions per difficulty + no duplicate base names + popularity_score & market_value=0 ───
      await t.test("6. Generates 50 easy/normal/hard basketball questions with unique base names and popularity_score", async () => {
        for (const diff of ["easy", "normal", "hard"]) {
          for (let i = 0; i < 50; i++) {
            const q = await gameRoutes.generateQuestionFromDB("basketball", diff);
            assert.ok(q, `Basketball ${diff} question #${i} should be generated`);
            assert.equal(q.options.length, 4, `Basketball ${diff} question #${i} should have 4 options`);

            const baseNames = new Set();
            for (const opt of q.options) {
              const base = sports.stripDisambiguationYear(opt.name);
              assert.equal(
                baseNames.has(base),
                false,
                `Duplicate base name "${base}" found in ${diff} question options: ${q.options.map((o) => o.name).join(", ")}`
              );
              baseNames.add(base);
              assert.equal(typeof opt.popularity_score, "number");
              assert.equal(Number(opt.market_value), 0);
            }
          }
        }
      });

      // ─── Test 7: Default ENABLED_SPORTS disables basketball (HTTP 400 + Socket error) ───
      await t.test("7. Default ENABLED_SPORTS rejects basketball HTTP and Socket.IO requests", async () => {
        delete process.env.ENABLED_SPORTS;
        try {
          const res = await testFetch(`${baseUrl}/api/game/singleplayer/question?sport=basketball`);
          assert.equal(res.status, 400);
          const body = await res.json();
          assert.equal(body.error, "Unsupported sport.");

          await assert.rejects(
            () => connectSocketIO(port, { token: token1, sport: "basketball" }),
            /Unsupported sport/
          );
        } finally {
          process.env.ENABLED_SPORTS = "football,basketball";
        }
      });
    } finally {
      if (httpServer) {
        io.close();
        await new Promise((r) => httpServer.close(r));
      }

      if (hasPreloadedBasketball) {
        await database.run("DELETE FROM daily_challenges WHERE sport = ?", [importTestSport]);
        await database.run(
          "DELETE FROM player_transfers WHERE player_id IN (SELECT id FROM players WHERE sport = ?)",
          [importTestSport]
        );
        await database.run(
          "DELETE FROM player_teams WHERE player_id IN (SELECT id FROM players WHERE sport = ?)",
          [importTestSport]
        );
        await database.run("DELETE FROM players WHERE sport = ?", [importTestSport]);
        await database.run("DELETE FROM teams WHERE sport = ?", [importTestSport]);
        sports.unregisterSport(importTestSport);
      }

      if (createdPlayerIds.length > 0) {
        const ph = createdPlayerIds.map(() => "?").join(",");
        await database.run(`DELETE FROM daily_challenges WHERE player_id IN (${ph})`, createdPlayerIds);
        await database.run(`DELETE FROM players WHERE id IN (${ph})`, createdPlayerIds);
      }
      if (createdTeamIds.length > 0) {
        const ph = createdTeamIds.map(() => "?").join(",");
        await database.run(
          `DELETE FROM daily_challenges WHERE team1_id IN (${ph}) OR team2_id IN (${ph})`,
          [...createdTeamIds, ...createdTeamIds]
        );
        await database.run(`DELETE FROM teams WHERE id IN (${ph})`, createdTeamIds);
      }
      if (createdUserIds.length > 0) {
        const ph = createdUserIds.map(() => "?").join(",");
        await database.run(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
      }

      if (importedDirectlyIntoBasketball) {
        await database.run("DELETE FROM daily_challenges WHERE sport = 'basketball'");
      }

      fs.rmSync(tmpDir, { recursive: true, force: true });
      gameRoutes.resetInMemoryStores();

      if (prevEnabledSports === undefined) delete process.env.ENABLED_SPORTS;
      else process.env.ENABLED_SPORTS = prevEnabledSports;

      await db.closePool();
    }
  }
);
