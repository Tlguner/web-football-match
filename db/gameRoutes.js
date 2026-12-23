const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const db = require("./db");
const { optionalAuth } = require("./authMiddleware");
const {
  DEFAULT_SPORT,
  getEnabledSports,
  getSport,
  parseSportOrRespond,
  getSafeScoreColumn,
  stripDisambiguationYear,
} = require("./sports");

// ─── Server-Authoritative Question & Session Stores ──────────────────────────
// Answers NEVER leave the server until verified; every questionId is one-time use.
const pendingQuestions = new Map(); // questionId -> { mode, sport, correctId, correctAnswer, ... }
const gameSessions = new Map();     // sessionId  -> { mode, sport, userId, lives, streak, ... }

const QUESTION_TTL_MS = 10 * 60 * 1000;       // 10 minutes for SP / Puzzle
const DAILY_QUESTION_TTL_MS = 30 * 60 * 1000; // 30 minutes for Daily (covers reading rules screen)
const SESSION_IDLE_TTL_MS = 30 * 60 * 1000;   // 30 minutes idle timeout

// Periodic cleanup so in-memory stores remain bounded
setInterval(() => {
  const now = Date.now();
  for (const [id, q] of pendingQuestions.entries()) {
    if (q.expiresAt <= now) {
      pendingQuestions.delete(id);
    }
  }
  for (const [id, s] of gameSessions.entries()) {
    if (now - s.updatedAt > SESSION_IDLE_TTL_MS) {
      gameSessions.delete(id);
    }
  }
}, 5 * 60 * 1000).unref();

// ─── Per-Sport Question Pools & Sliding Windows ──────────────────────────────
const POOL_TARGET_SIZE = 15;
const MAX_RECENT_PLAYERS = 15;
const sportCaches = new Map(); // sport -> { pools, recentTeamIds, recentPlayerIds }

function getSportCache(sport) {
  if (!sportCaches.has(sport)) {
    sportCaches.set(sport, {
      pools: { easy: [], normal: [], hard: [] },
      recentTeamIds: { easy: [], normal: [], hard: [] },
      recentPlayerIds: { easy: [], normal: [], hard: [] },
    });
  }
  return sportCaches.get(sport);
}

function recordRecentTeams(sport, difficulty, id1, id2) {
  const cache = getSportCache(sport);
  const sportCfg = getSport(sport);
  const arr = cache.recentTeamIds[difficulty];
  arr.push(id1, id2);
  const max = (sportCfg.singleplayer.recentTeamsMax && sportCfg.singleplayer.recentTeamsMax[difficulty]) || 14;
  while (arr.length > max) arr.shift();
}

function recordRecentPlayer(sport, difficulty, playerId) {
  const cache = getSportCache(sport);
  const arr = cache.recentPlayerIds[difficulty];
  arr.push(playerId);
  while (arr.length > MAX_RECENT_PLAYERS) arr.shift();
}

/**
 * Helper: Build safe SQL score filter clause using an allowlisted column from sport config.
 */
function buildScoreClause(alias, scoreCol, rule) {
  if (!rule) return { clause: "", params: [] };
  const clauses = [];
  const params = [];
  const colExpr = alias ? `COALESCE(${alias}.${scoreCol}, 0)` : `COALESCE(${scoreCol}, 0)`;

  if (typeof rule.min === "number") {
    clauses.push(`${colExpr} >= ?`);
    params.push(rule.min);
  }
  if (typeof rule.maxExclusive === "number") {
    clauses.push(`${colExpr} < ?`);
    params.push(rule.maxExclusive);
  }
  return {
    clause: clauses.length > 0 ? `AND ${clauses.join(" AND ")}` : "",
    params,
  };
}

function matchesScoreRule(row, scoreCol, rule) {
  const val = Number(row[scoreCol]) || 0;
  if (typeof rule.min === "number" && val < rule.min) return false;
  if (typeof rule.maxExclusive === "number" && val >= rule.maxExclusive) return false;
  return true;
}

/**
 * Helper: Build team pool filter clause (`names`, `leagues`, or `all`) from sport config.
 */
function buildTeamPoolClause(alias, poolSpec) {
  if (!poolSpec || poolSpec.type === "all" || !Array.isArray(poolSpec.values) || poolSpec.values.length === 0) {
    return { clause: "", params: [] };
  }
  const placeholders = poolSpec.values.map(() => "?").join(",");
  if (poolSpec.type === "names") {
    return { clause: `AND ${alias}.name IN (${placeholders})`, params: [...poolSpec.values] };
  }
  if (poolSpec.type === "leagues") {
    return { clause: `AND ${alias}.league IN (${placeholders})`, params: [...poolSpec.values] };
  }
  return { clause: "", params: [] };
}

function mapPlayerPublicFields(p) {
  const mapped = {
    id: p.id,
    name: p.name,
    country: p.country,
    position: p.position,
    market_value: p.market_value,
  };
  if (p.popularity_score !== undefined && p.popularity_score !== null) {
    mapped.popularity_score = Number(p.popularity_score);
  }
  return mapped;
}

/**
 * Server-side XP calculator (Single Source of Truth — client cannot influence XP).
 */
function calculateServerXP({ mode, difficulty = "normal", timeRemaining = 0, maxTime = 15, streak = 0 }) {
  if (mode === "puzzle") {
    return 10;
  }

  let base = 10;
  if (mode === "singleplayer") {
    if (difficulty === "hard") base = 20;
    else if (difficulty === "normal") base = 15;
    else base = 10;
  } else if (mode === "daily") {
    base = 15;
  }

  const speedBonus = timeRemaining >= Math.ceil(maxTime * (2 / 3)) ? 5 : 0;

  let streakBonus = 0;
  if (mode === "singleplayer") {
    if (streak >= 10) streakBonus = 10;
    else if (streak >= 5) streakBonus = 5;
  }

  return base + speedBonus + streakBonus;
}

/**
 * Atomically awards shared XP and recalculates level in PostgreSQL.
 */
async function awardServerXP(database, userId, xpAmount) {
  if (!userId || !xpAmount || xpAmount <= 0) return null;

  const updated = await database.get(
    `UPDATE users
     SET xp = COALESCE(xp, 0) + ?,
         level = FLOOR((COALESCE(xp, 0) + ?) / 100) + 1
     WHERE id = ?
     RETURNING xp, level`,
    [xpAmount, xpAmount, userId]
  );

  if (!updated) return null;

  const newXP = Number(updated.xp) || 0;
  const newLevel = Number(updated.level) || 1;
  const oldXP = Math.max(0, newXP - xpAmount);
  const oldLevel = Math.floor(oldXP / 100) + 1;

  return {
    xpAwarded: xpAmount,
    oldXP,
    newXP,
    oldLevel,
    newLevel,
    leveledUp: newLevel > oldLevel,
  };
}

/**
 * Core helper to generate a singleplayer/daily question for a specific sport directly from PostgreSQL.
 * Every query is strictly scoped to `sport` (including fallback & random distractor queries).
 */
async function generateQuestionFromDB(sport, difficulty, excludedPlayerIds = []) {
  const database = await db.getDB();
  const sportCfg = getSport(sport);
  const scoreCol = getSafeScoreColumn(sport);
  const cache = getSportCache(sport);

  let team1Id;
  let team2Id;

  if (difficulty === "easy" || difficulty === "normal") {
    const poolSpec =
      difficulty === "easy"
        ? sportCfg.singleplayer.easyTeamPool
        : sportCfg.singleplayer.normalTeamPool;
    const minCommon = (poolSpec && poolSpec.minCommon) || 2;
    const recentIds = cache.recentTeamIds[difficulty];
    const excClause =
      recentIds.length > 0 ? `AND t.id NOT IN (${recentIds.map(() => "?").join(",")})` : "";

    const pivotPool = buildTeamPoolClause("t", poolSpec);
    let pivot = await database.get(
      `SELECT t.id
       FROM teams t
       WHERE t.sport = ?
       ${pivotPool.clause}
       ${excClause}
       ORDER BY RANDOM()
       LIMIT 1`,
      [sport, ...pivotPool.params, ...recentIds]
    );

    // Fallback if recent exclusions exhausted the team pool (e.g. small datasets)
    if (!pivot && recentIds.length > 0) {
      pivot = await database.get(
        `SELECT t.id
         FROM teams t
         WHERE t.sport = ?
         ${pivotPool.clause}
         ORDER BY RANDOM()
         LIMIT 1`,
        [sport, ...pivotPool.params]
      );
    }

    if (!pivot) return null;

    const partnerPool = buildTeamPoolClause("t2", poolSpec);
    const excPartnerClause =
      recentIds.length > 0 ? `AND t2.id NOT IN (${recentIds.map(() => "?").join(",")})` : "";

    let partner = await database.get(
      `SELECT pt2.team_id, COUNT(*) as common_count
       FROM player_teams pt1
       JOIN players p ON pt1.player_id = p.id
       JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
       JOIN teams t2 ON pt2.team_id = t2.id
       WHERE p.sport = ?
         AND pt1.team_id = ?
         AND t2.sport = ?
         ${partnerPool.clause}
         ${excPartnerClause}
       GROUP BY pt2.team_id
       HAVING COUNT(*) >= ?
       ORDER BY RANDOM()
       LIMIT 1`,
      [pivot.id, sport, pivot.id, sport, ...partnerPool.params, ...recentIds, minCommon]
    );

    if (!partner) {
      // Fallback: Try without excluding recently used partner
      partner = await database.get(
        `SELECT pt2.team_id, COUNT(*) as common_count
         FROM player_teams pt1
         JOIN players p ON pt1.player_id = p.id
         JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
         JOIN teams t2 ON pt2.team_id = t2.id
         WHERE p.sport = ?
           AND pt1.team_id = ?
           AND t2.sport = ?
           ${partnerPool.clause}
         GROUP BY pt2.team_id
         HAVING COUNT(*) >= ?
         ORDER BY RANDOM()
         LIMIT 1`,
        [pivot.id, sport, pivot.id, sport, ...partnerPool.params, minCommon]
      );
    }

    if (!partner && minCommon > 1) {
      // Fallback for smaller datasets: allow >= 1 common player
      partner = await database.get(
        `SELECT pt2.team_id, COUNT(*) as common_count
         FROM player_teams pt1
         JOIN players p ON pt1.player_id = p.id
         JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
         JOIN teams t2 ON pt2.team_id = t2.id
         WHERE p.sport = ?
           AND pt1.team_id = ?
           AND t2.sport = ?
           ${partnerPool.clause}
         GROUP BY pt2.team_id
         HAVING COUNT(*) >= 1
         ORDER BY RANDOM()
         LIMIT 1`,
        [pivot.id, sport, pivot.id, sport, ...partnerPool.params]
      );
    }

    if (!partner) return null;

    team1Id = pivot.id;
    team2Id = partner.team_id;
    recordRecentTeams(sport, difficulty, team1Id, team2Id);
  } else {
    // Hard mode (unrestricted random within sport — any player with 2+ teams in this sport)
    const randomPlayerRow = await database.get(
      `SELECT pt.player_id, COUNT(pt.team_id) AS team_count
       FROM player_teams pt
       JOIN players p ON pt.player_id = p.id
       JOIN teams t ON pt.team_id = t.id
       WHERE p.sport = ? AND t.sport = ?
       GROUP BY pt.player_id
       HAVING COUNT(pt.team_id) >= 2
       ORDER BY RANDOM()
       LIMIT 1`,
      [sport, sport]
    );

    if (!randomPlayerRow) return null;

    const playerTeams = await database.all(
      `SELECT pt.team_id
       FROM player_teams pt
       JOIN teams t ON pt.team_id = t.id
       WHERE pt.player_id = ? AND t.sport = ?`,
      [randomPlayerRow.player_id, sport]
    );

    if (playerTeams.length < 2) return null;

    const shuffledTeams = playerTeams.sort(() => 0.5 - Math.random());
    team1Id = shuffledTeams[0].team_id;
    team2Id = shuffledTeams[1].team_id;
  }

  // Fetch details for both teams (scoped to sport)
  const team1 = await database.get(
    "SELECT id, COALESCE(display_name, name) as name, league FROM teams WHERE id = ? AND sport = ?",
    [team1Id, sport]
  );
  const team2 = await database.get(
    "SELECT id, COALESCE(display_name, name) as name, league FROM teams WHERE id = ? AND sport = ?",
    [team2Id, sport]
  );

  if (!team1 || !team2) return null;

  // Fetch all common players who played for both teams in this sport
  const commonPlayers = await database.all(
    `SELECT p.id, p.name, p.country, p.position, p.market_value, p.popularity_score
     FROM players p
     JOIN player_teams pt1 ON p.id = pt1.player_id
     JOIN player_teams pt2 ON p.id = pt2.player_id
     WHERE p.sport = ? AND pt1.team_id = ? AND pt2.team_id = ?`,
    [sport, team1Id, team2Id]
  );

  if (commonPlayers.length === 0) return null;

  // Filter common players using sport-configured difficulty threshold cascade
  const filterCascade = sportCfg.singleplayer.answerFilters[difficulty] || [];
  let eligibleCommon = [];
  for (const rule of filterCascade) {
    eligibleCommon = commonPlayers.filter((p) => matchesScoreRule(p, scoreCol, rule));
    if (eligibleCommon.length > 0) break;
  }
  if (eligibleCommon.length === 0) {
    eligibleCommon = commonPlayers;
  }

  // Pick correctAnswer first so distractors never collide with its base name (e.g. same-name players)
  let correctAnswer;
  const excPlayers = (cache.recentPlayerIds[difficulty] || []).concat(excludedPlayerIds);
  let availableCommon = eligibleCommon.filter((p) => !excPlayers.includes(p.id));
  if (availableCommon.length === 0) {
    availableCommon = eligibleCommon;
  }

  if (difficulty === "easy" && sportCfg.preferMultiTeamAnswer && availableCommon.length > 1) {
    const popularityRows = await database.all(
      `SELECT pt.player_id, COUNT(pt.team_id) as team_count
       FROM player_teams pt
       JOIN teams t ON pt.team_id = t.id
       WHERE t.sport = ?
         AND pt.player_id IN (${availableCommon.map(() => "?").join(",")})
       GROUP BY pt.player_id
       ORDER BY team_count DESC`,
      [sport, ...availableCommon.map((p) => p.id)]
    );

    const topCount = Math.max(1, Math.ceil(popularityRows.length / 2));
    const popularIds = new Set(popularityRows.slice(0, topCount).map((r) => r.player_id));
    const popularPlayers = availableCommon.filter((p) => popularIds.has(p.id));
    correctAnswer = popularPlayers[Math.floor(Math.random() * popularPlayers.length)];
  } else {
    correctAnswer = availableCommon[Math.floor(Math.random() * availableCommon.length)];
  }

  recordRecentPlayer(sport, difficulty, correctAnswer.id);

  // Track base names (without trailing birth-year suffix) so no two options share the same display name
  const usedOptionBaseNames = new Set([stripDisambiguationYear(correctAnswer.name)]);
  let distractors = [];
  const appendUniqueDistractors = (candidates) => {
    for (const cand of candidates || []) {
      if (distractors.length >= 3) break;
      if (distractors.some((d) => d.id === cand.id)) continue;
      const baseName = stripDisambiguationYear(cand.name);
      if (usedOptionBaseNames.has(baseName)) continue;
      usedOptionBaseNames.add(baseName);
      distractors.push(cand);
    }
  };

  // Fetch realistic distractors (played for team1 or team2, but not both, strictly within sport)
  const primaryDistractorRule = sportCfg.singleplayer.distractorPrimary[difficulty];
  const primaryScore = buildScoreClause("p", scoreCol, primaryDistractorRule);

  const primaryCandidates = await database.all(
    `SELECT id, name, country, position, market_value, popularity_score
     FROM (
       SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value, p.popularity_score
       FROM players p
       JOIN player_teams pt ON p.id = pt.player_id
       WHERE p.sport = ?
         AND (pt.team_id = ? OR pt.team_id = ?)
         ${primaryScore.clause}
         AND p.id NOT IN (
           SELECT player_id FROM player_teams WHERE team_id = ?
           INTERSECT
           SELECT player_id FROM player_teams WHERE team_id = ?
         )
     ) sub
     ORDER BY RANDOM()
     LIMIT 10`,
    [sport, team1Id, team2Id, ...primaryScore.params, team1Id, team2Id]
  );
  appendUniqueDistractors(primaryCandidates);

  // Fallback 1: relax score threshold on the same two teams
  if (distractors.length < 3) {
    const fetchLimit = (3 - distractors.length) * 4;
    const existingIds = distractors.map((d) => d.id);
    const placeholders = existingIds.length > 0 ? existingIds.map(() => "?").join(",") : "0";

    const orderClause =
      difficulty === "hard"
        ? `p.${scoreCol} ASC`
        : `p.${scoreCol} DESC`;

    const hardFallbackMax = sportCfg.singleplayer.distractorFallbackHardMax;
    const hardRule =
      difficulty === "hard" && typeof hardFallbackMax === "number"
        ? { maxExclusive: hardFallbackMax }
        : null;
    const fbScore = buildScoreClause("p", scoreCol, hardRule);

    const fallbackDistractors = await database.all(
      `SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value, p.popularity_score
       FROM players p
       JOIN player_teams pt ON p.id = pt.player_id
       WHERE p.sport = ?
         AND (pt.team_id = ? OR pt.team_id = ?)
         AND p.id NOT IN (${placeholders})
         ${fbScore.clause}
         AND p.id NOT IN (
           SELECT player_id FROM player_teams WHERE team_id = ?
           INTERSECT
           SELECT player_id FROM player_teams WHERE team_id = ?
         )
       ORDER BY ${orderClause}
       LIMIT ?`,
      [sport, team1Id, team2Id, ...existingIds, ...fbScore.params, team1Id, team2Id, fetchLimit]
    );

    appendUniqueDistractors(fallbackDistractors);
  }

  // Fallback 2: random players from the same sport matching difficulty score rule
  if (distractors.length < 3) {
    const fetchLimit = (3 - distractors.length) * 4;
    const commonPlayerIds = commonPlayers.map((p) => p.id);
    const distractorIds = distractors.map((d) => d.id);
    const combinedExcluded = commonPlayerIds.concat(distractorIds);
    const placeholders = combinedExcluded.length > 0 ? combinedExcluded.map(() => "?").join(",") : "0";

    const rndSpec = sportCfg.singleplayer.distractorRandomFallback[difficulty];
    const rndScore = buildScoreClause("p", scoreCol, rndSpec);

    let randomFallback;
    if (rndSpec && rndSpec.requireTeamJoin) {
      randomFallback = await database.all(
        `SELECT id, name, country, position, market_value, popularity_score
         FROM (
           SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value, p.popularity_score
           FROM players p
           JOIN player_teams pt ON p.id = pt.player_id
           WHERE p.sport = ?
             AND p.id NOT IN (${placeholders})
             ${rndScore.clause}
         ) sub
         ORDER BY RANDOM()
         LIMIT ?`,
        [sport, ...combinedExcluded, ...rndScore.params, fetchLimit]
      );
    } else {
      randomFallback = await database.all(
        `SELECT p.id, p.name, p.country, p.position, p.market_value, p.popularity_score
         FROM players p
         WHERE p.sport = ?
           AND p.id NOT IN (${placeholders})
           ${rndScore.clause}
         ORDER BY RANDOM()
         LIMIT ?`,
        [sport, ...combinedExcluded, ...rndScore.params, fetchLimit]
      );
    }

    appendUniqueDistractors(randomFallback);
  }

  // Fallback 3: any remaining non-common players strictly within this sport (for tiny test fixtures)
  if (distractors.length < 3) {
    const fetchLimit = (3 - distractors.length) * 4;
    const combinedExcluded = commonPlayers.map((p) => p.id).concat(distractors.map((d) => d.id));
    const placeholders = combinedExcluded.length > 0 ? combinedExcluded.map(() => "?").join(",") : "0";

    const finalFallback = await database.all(
      `SELECT p.id, p.name, p.country, p.position, p.market_value, p.popularity_score
       FROM players p
       WHERE p.sport = ?
         AND p.id NOT IN (${placeholders})
       ORDER BY RANDOM()
       LIMIT ?`,
      [sport, ...combinedExcluded, fetchLimit]
    );
    appendUniqueDistractors(finalFallback);
  }

  const options = [correctAnswer, ...distractors].sort(() => 0.5 - Math.random());

  return {
    team1,
    team2,
    options: options.map(mapPlayerPublicFields),
    correctAnswer: {
      id: correctAnswer.id,
      name: correctAnswer.name,
      ...(correctAnswer.popularity_score !== undefined && correctAnswer.popularity_score !== null
        ? { popularity_score: Number(correctAnswer.popularity_score) }
        : {}),
    },
    commonPlayersDetails: commonPlayers.map(mapPlayerPublicFields),
  };
}

/**
 * Register a question in server-side memory and return ONLY safe public fields (no answer!).
 */
function registerPendingQuestion({
  mode,
  sport = DEFAULT_SPORT,
  difficulty = null,
  date = null,
  sessionId = null,
  userId = null,
  correctId,
  correctAnswer,
  commonPlayersDetails = [],
  maxTime = 15,
  ttlMs = QUESTION_TTL_MS,
  publicFields = {},
}) {
  const questionId = crypto.randomUUID();
  const publicPayload = {
    ...publicFields,
    questionId,
    ...(sessionId ? { sessionId } : {}),
  };

  pendingQuestions.set(questionId, {
    mode,
    sport,
    difficulty,
    date,
    sessionId,
    userId,
    correctId,
    correctAnswer,
    commonPlayersDetails,
    maxTime,
    createdAt: Date.now(),
    startedAt: mode === "daily" ? null : Date.now(),
    expiresAt: Date.now() + ttlMs,
    publicPayload,
  });

  return { questionId, publicPayload };
}

// Background replenisher helper (scoped per sport)
async function replenishPool(sport, difficulty) {
  try {
    const q = await generateQuestionFromDB(sport, difficulty);
    if (q) {
      getSportCache(sport).pools[difficulty].push(q);
    }
  } catch (err) {
    console.error(`[Question Cache] Failed to generate background question for ${sport}/${difficulty}:`, err);
  }
}

/**
 * Warms up in-memory singleplayer question pools for every enabled sport.
 * Invoked by server.js strictly AFTER initRuntimeTables() completes.
 */
function warmupQuestionPools() {
  if (!process.env.DATABASE_URL) return;
  const enabledSports = getEnabledSports();
  setTimeout(async () => {
    try {
      console.log(`[Question Cache] Warming up singleplayer pools for enabled sports: ${enabledSports.join(", ")}...`);
      for (const sport of enabledSports) {
        for (let i = 0; i < 5; i++) {
          await replenishPool(sport, "easy");
          await replenishPool(sport, "normal");
          await replenishPool(sport, "hard");
        }
      }
    } catch (err) {
      console.error("[Question Cache] Warmup failed:", err);
    }
  }, 3000).unref();
}

/**
 * Clears in-memory question pools, pending questions, and sessions (used in tests).
 */
function resetInMemoryStores() {
  pendingQuestions.clear();
  gameSessions.clear();
  sportCaches.clear();
}

/**
 * GET /api/game/singleplayer/question
 * Starts or continues a server-tracked singleplayer run and returns a question WITHOUT the answer.
 */
router.get("/singleplayer/question", optionalAuth, async (req, res) => {
  try {
    const sport = parseSportOrRespond(req.query.sport, res);
    if (!sport) return;

    const rawDiff = String(req.query.difficulty || "hard").toLowerCase();
    const difficulty = ["easy", "normal", "hard"].includes(rawDiff) ? rawDiff : "hard";
    const userId = req.user ? req.user.id : null;
    const requestedSessionId = req.query.sessionId ? String(req.query.sessionId) : null;
    const forceNewSession = req.query.newSession === "1" || req.query.newSession === "true";

    let session = null;
    if (!forceNewSession && requestedSessionId && gameSessions.has(requestedSessionId)) {
      const existing = gameSessions.get(requestedSessionId);
      if (
        existing.mode === "singleplayer" &&
        existing.sport === sport &&
        existing.difficulty === difficulty &&
        existing.userId === userId &&
        existing.lives > 0
      ) {
        session = existing;
      }
    }

    if (!session) {
      const newSessionId = crypto.randomUUID();
      session = {
        id: newSessionId,
        mode: "singleplayer",
        sport,
        userId,
        difficulty,
        lives: 3,
        streak: 0,
        accumulatedXP: 0,
        runStartXP: null,
        latestXPState: null,
        activeQuestionId: null,
        updatedAt: Date.now(),
      };
      gameSessions.set(newSessionId, session);
    }

    // Prevent skipping/cherry-picking: handle any previously issued unanswered question on this session
    if (session.activeQuestionId) {
      const activeQ = pendingQuestions.get(session.activeQuestionId);
      const isStillLive =
        activeQ &&
        activeQ.expiresAt > Date.now() &&
        Date.now() - activeQ.createdAt <= (activeQ.maxTime + 5) * 1000;

      if (isStillLive) {
        session.updatedAt = Date.now();
        return res.json(activeQ.publicPayload);
      }

      // Expired or abandoned unanswered question counts as a timeout (-1 life)
      pendingQuestions.delete(session.activeQuestionId);
      session.activeQuestionId = null;
      session.lives = Math.max(0, session.lives - 1);
      if (session.lives <= 0) {
        gameSessions.delete(session.id);
        return res.status(410).json({
          error: "Session expired.",
          sessionExpired: true,
          lives: 0,
          streak: session.streak,
        });
      }
    }

    // Retrieve from sport-specific pool
    const pool = getSportCache(sport).pools[difficulty];
    let question = pool.pop();

    // Trigger async replenishment in background if pool is running low
    if (pool.length < POOL_TARGET_SIZE) {
      replenishPool(sport, difficulty);
    }

    // Fallback if pool is empty
    if (!question) {
      question = await generateQuestionFromDB(sport, difficulty);
    }

    if (!question) {
      return res.status(500).json({ error: "Failed to generate singleplayer question." });
    }

    const { questionId, publicPayload } = registerPendingQuestion({
      mode: "singleplayer",
      sport,
      difficulty,
      sessionId: session.id,
      userId,
      correctId: question.correctAnswer.id,
      correctAnswer: question.correctAnswer,
      commonPlayersDetails: question.commonPlayersDetails || [],
      maxTime: 15,
      publicFields: {
        team1: question.team1,
        team2: question.team2,
        options: question.options,
        lives: session.lives,
        streak: session.streak,
      },
    });

    session.activeQuestionId = questionId;
    session.updatedAt = Date.now();

    return res.json(publicPayload);
  } catch (err) {
    console.error("Error serving singleplayer question:", err);
    return res.status(500).json({ error: "Failed to generate question." });
  }
});

/**
 * GET /api/game/daily/archive
 * Returns list of all generated challenge dates for the requested sport.
 */
router.get("/daily/archive", async (req, res) => {
  try {
    const sport = parseSportOrRespond(req.query.sport, res);
    if (!sport) return;

    const database = await db.getDB();
    const rows = await database.all(
      "SELECT date FROM daily_challenges WHERE sport = ? ORDER BY date DESC",
      [sport]
    );
    return res.json({ dates: rows.map((r) => r.date) });
  } catch (err) {
    console.error("Error fetching daily challenge archive:", err);
    return res.status(500).json({ error: "Failed to fetch archive." });
  }
});

/**
 * GET /api/game/daily/history
 * Returns the authenticated user's daily challenge attempts for the requested sport.
 */
router.get("/daily/history", optionalAuth, async (req, res) => {
  const sport = parseSportOrRespond(req.query.sport, res);
  if (!sport) return;

  if (!req.user) {
    return res.json({ attempts: {} });
  }

  try {
    const database = await db.getDB();
    const rows = await database.all(
      "SELECT date, result, selected_option_id, seconds_spent FROM user_daily_attempts WHERE user_id = ? AND sport = ? ORDER BY date DESC",
      [req.user.id, sport]
    );
    const attempts = {};
    for (const row of rows) {
      attempts[row.date] = {
        result: row.result,
        selectedOptionId: row.selected_option_id,
        secondsSpent: row.seconds_spent || 0,
      };
    }
    return res.json({ attempts });
  } catch (err) {
    console.error("Error fetching user daily history:", err);
    return res.status(500).json({ error: "Failed to fetch daily history." });
  }
});

/**
 * POST /api/game/daily/start
 * Marks the exact server timestamp when the player begins the 30s Daily Challenge timer.
 * Uses the sport stored on pendingQuestions (never trusts client sport).
 */
router.post("/daily/start", optionalAuth, (req, res) => {
  const { questionId } = req.body || {};
  if (!questionId) {
    return res.status(400).json({ error: "questionId is required." });
  }

  const pending = pendingQuestions.get(questionId);
  if (!pending || pending.mode !== "daily" || pending.expiresAt <= Date.now()) {
    return res.status(404).json({ error: "Daily challenge session not found or expired." });
  }

  if (pending.userId !== null && (!req.user || req.user.id !== pending.userId)) {
    return res.status(403).json({ error: "Forbidden." });
  }

  if (!pending.startedAt) {
    pending.startedAt = Date.now();
  }

  return res.json({ started: true });
});

/**
 * GET /api/game/daily
 * Returns the cached daily challenge for a specific sport & date (or today), or generates a new one.
 */
router.get("/daily", optionalAuth, async (req, res) => {
  try {
    const sport = parseSportOrRespond(req.query.sport, res);
    if (!sport) return;

    const database = await db.getDB();
    const userId = req.user ? req.user.id : null;

    const today = new Date().toLocaleDateString("en-CA");
    let targetDate = today;

    if (req.query.date) {
      const requestedDate = String(req.query.date).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
        return res.status(400).json({ error: "Invalid date format. Expected YYYY-MM-DD." });
      }
      if (requestedDate > today) {
        return res.status(400).json({ error: "Cannot access future daily challenges." });
      }
      targetDate = requestedDate;
    }

    let payload = null;
    const challengeRow = await database.get(
      "SELECT * FROM daily_challenges WHERE sport = ? AND date = ?",
      [sport, targetDate]
    );

    if (challengeRow) {
      payload = JSON.parse(challengeRow.options_json);
      payload.date = targetDate;
    } else {
      const recentDailies = await database.all(
        "SELECT player_id FROM daily_challenges WHERE sport = ? ORDER BY date DESC LIMIT 30",
        [sport]
      );
      const excludedPlayerIds = recentDailies
        .map((row) => row.player_id)
        .filter((id) => id != null);

      const question = await generateQuestionFromDB(sport, "normal", excludedPlayerIds);
      if (!question) {
        return res.status(500).json({ error: "Failed to generate daily challenge." });
      }
      question.date = targetDate;

      try {
        await database.run(
          `INSERT INTO daily_challenges (sport, date, team1_id, team2_id, player_id, options_json)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            sport,
            targetDate,
            question.team1.id,
            question.team2.id,
            question.correctAnswer.id,
            JSON.stringify(question),
          ]
        );
        payload = question;
      } catch (insertErr) {
        const existing = await database.get(
          "SELECT * FROM daily_challenges WHERE sport = ? AND date = ?",
          [sport, targetDate]
        );
        if (existing) {
          payload = JSON.parse(existing.options_json);
          payload.date = targetDate;
        } else {
          throw insertErr;
        }
      }
    }

    // If authenticated user already completed this date for this sport, return saved attempt directly
    if (userId) {
      const existingAttempt = await database.get(
        "SELECT result, selected_option_id, seconds_spent FROM user_daily_attempts WHERE user_id = ? AND sport = ? AND date = ?",
        [userId, sport, targetDate]
      );

      if (existingAttempt) {
        return res.json({
          date: targetDate,
          team1: payload.team1,
          team2: payload.team2,
          options: payload.options,
          alreadyAttempted: true,
          attempt: {
            result: existingAttempt.result,
            selectedOptionId: existingAttempt.selected_option_id,
            secondsSpent: existingAttempt.seconds_spent || 0,
          },
          correctAnswer: payload.correctAnswer,
          commonPlayersDetails: payload.commonPlayersDetails || [],
        });
      }
    }

    // Register unanswered daily challenge server-side (no answer sent to client)
    const { publicPayload } = registerPendingQuestion({
      mode: "daily",
      sport,
      date: targetDate,
      userId,
      correctId: payload.correctAnswer.id,
      correctAnswer: payload.correctAnswer,
      commonPlayersDetails: payload.commonPlayersDetails || [],
      maxTime: 30,
      ttlMs: DAILY_QUESTION_TTL_MS,
      publicFields: {
        date: targetDate,
        team1: payload.team1,
        team2: payload.team2,
        options: payload.options,
        alreadyAttempted: false,
      },
    });

    return res.json(publicPayload);
  } catch (err) {
    console.error("Error serving daily challenge:", err);
    return res.status(500).json({ error: "Failed to get daily challenge." });
  }
});

/**
 * GET /api/game/puzzle/question
 * Generates a career path puzzle question for the requested sport and stores the answer server-side.
 */
router.get("/puzzle/question", optionalAuth, async (req, res) => {
  try {
    const sport = parseSportOrRespond(req.query.sport, res);
    if (!sport) return;

    const sportCfg = getSport(sport);
    const scoreCol = getSafeScoreColumn(sport);
    const puzzleCfg = sportCfg.puzzle;

    const database = await db.getDB();
    const userId = req.user ? req.user.id : null;
    const requestedSessionId = req.query.sessionId ? String(req.query.sessionId) : null;
    const forceNewSession = req.query.newSession === "1" || req.query.newSession === "true";

    let session = null;
    if (!forceNewSession && requestedSessionId && gameSessions.has(requestedSessionId)) {
      const existing = gameSessions.get(requestedSessionId);
      if (existing.mode === "puzzle" && existing.sport === sport && existing.userId === userId) {
        session = existing;
      }
    }

    if (!session) {
      const newSessionId = crypto.randomUUID();
      session = {
        id: newSessionId,
        mode: "puzzle",
        sport,
        userId,
        streak: 0,
        activeQuestionId: null,
        updatedAt: Date.now(),
      };
      gameSessions.set(newSessionId, session);
    }

    // Prevent skipping unanswered puzzles without losing streak
    if (session.activeQuestionId) {
      const activeQ = pendingQuestions.get(session.activeQuestionId);
      const isStillLive =
        activeQ &&
        activeQ.expiresAt > Date.now() &&
        Date.now() - activeQ.createdAt <= (activeQ.maxTime + 5) * 1000;

      if (isStillLive) {
        session.updatedAt = Date.now();
        return res.json(activeQ.publicPayload);
      }

      pendingQuestions.delete(session.activeQuestionId);
      session.activeQuestionId = null;
      session.streak = 0;
    }

    const cleanName = (raw) => {
      if (!raw) return "";
      if (puzzleCfg.useCleanName && typeof puzzleCfg.cleanTransferClubName === "function") {
        return puzzleCfg.cleanTransferClubName(raw);
      }
      return String(raw).trim();
    };

    const minScore = typeof puzzleCfg.minScore === "number" ? puzzleCfg.minScore : 0;
    const minDistinctTeams = puzzleCfg.minDistinctTeams || 3;

    let maxRetries = 15;
    while (maxRetries > 0) {
      maxRetries--;

      // Select a random famous player in this sport with enough distinct transfer destination teams
      const randomPlayer = await database.get(
        `SELECT p.id, p.name, p.country, p.position
         FROM players p
         JOIN player_transfers pt ON p.id = pt.player_id
         WHERE p.sport = ?
           AND COALESCE(p.${scoreCol}, 0) >= ?
         GROUP BY p.id
         HAVING COUNT(DISTINCT pt.to_team_name) >= ?
         ORDER BY RANDOM()
         LIMIT 1`,
        [sport, minScore, minDistinctTeams]
      );

      if (!randomPlayer) continue;

      const transfers = await database.all(
        `SELECT from_team_name, to_team_name, transfer_date, season_name
         FROM player_transfers
         WHERE player_id = ?
         ORDER BY transfer_date ASC`,
        [randomPlayer.id]
      );

      if (!transfers || transfers.length === 0) continue;

      const clubs = [];
      for (const tr of transfers) {
        const from = cleanName(tr.from_team_name);
        const to = cleanName(tr.to_team_name);

        if (from && clubs.length === 0) {
          clubs.push(from);
        }
        if (to) {
          if (clubs.length === 0) {
            clubs.push(to);
          } else if (clubs[clubs.length - 1] !== to) {
            clubs.push(to);
          }
        }
      }

      if (clubs.length < minDistinctTeams) continue;

      // Match clubs strictly within this sport's teams table
      const validHiddenOptions = [];
      const pathWithLeagues = [];
      for (let i = 0; i < clubs.length; i++) {
        const clubName = clubs[i];
        let dbTeam;
        if (puzzleCfg.teamLookupMode === "exact") {
          dbTeam = await database.get(
            `SELECT id, COALESCE(display_name, name) as name, league
             FROM teams
             WHERE sport = ?
               AND (LOWER(name) = LOWER(?) OR LOWER(COALESCE(display_name, '')) = LOWER(?))
             LIMIT 1`,
            [sport, clubName, clubName]
          );
        } else {
          const resolvedName =
            typeof puzzleCfg.mapTransferTeamName === "function"
              ? puzzleCfg.mapTransferTeamName(clubName)
              : clubName.toLowerCase();
          dbTeam = await database.get(
            `SELECT id, COALESCE(display_name, name) as name, league
             FROM teams
             WHERE sport = ?
               AND (
                 LOWER(name) = LOWER(?)
                 OR LOWER(COALESCE(display_name, '')) = LOWER(?)
                 OR LOWER(name) LIKE '%' || ? || '%'
                 OR LOWER(COALESCE(display_name, '')) LIKE '%' || ? || '%'
                 OR ? LIKE '%' || LOWER(name) || '%'
                 OR (display_name IS NOT NULL AND ? LIKE '%' || LOWER(display_name) || '%')
               )
             LIMIT 1`,
            [sport, clubName, clubName, resolvedName, resolvedName, resolvedName, resolvedName]
          );
        }

        if (dbTeam) {
          validHiddenOptions.push({ index: i, dbTeam });
          pathWithLeagues.push({ name: dbTeam.name, league: dbTeam.league });
        } else {
          pathWithLeagues.push({ name: clubName, league: null });
        }
      }

      if (validHiddenOptions.length === 0) continue;

      const selected = validHiddenOptions[Math.floor(Math.random() * validHiddenOptions.length)];
      const correctAnswer = selected.dbTeam;

      const pathCopy = [...pathWithLeagues];
      pathCopy[selected.index] = { name: "?", league: null };

      // Fetch 3 random distractors strictly from THIS sport's teams table
      const distractors = await database.all(
        `SELECT id, COALESCE(display_name, name) as name, league
         FROM teams
         WHERE sport = ? AND id != ?
         ORDER BY RANDOM()
         LIMIT 3`,
        [sport, correctAnswer.id]
      );

      const options = [
        { id: correctAnswer.id, name: correctAnswer.name, league: correctAnswer.league },
        ...distractors.map((d) => ({ id: d.id, name: d.name, league: d.league })),
      ].sort(() => 0.5 - Math.random());

      const { questionId, publicPayload } = registerPendingQuestion({
        mode: "puzzle",
        sport,
        sessionId: session.id,
        userId,
        correctId: correctAnswer.id,
        correctAnswer: {
          id: correctAnswer.id,
          name: correctAnswer.name,
          league: correctAnswer.league,
        },
        maxTime: 30,
        publicFields: {
          playerName: randomPlayer.name,
          playerPosition: randomPlayer.position,
          playerCountry: randomPlayer.country,
          path: pathCopy,
          options,
          streak: session.streak,
        },
      });

      session.activeQuestionId = questionId;
      session.updatedAt = Date.now();

      return res.json(publicPayload);
    }

    return res.status(500).json({ error: "Failed to generate puzzle question." });
  } catch (err) {
    console.error("Error serving puzzle question:", err);
    return res.status(500).json({ error: "Failed to generate puzzle question." });
  }
});

/**
 * POST /api/game/verify-answer
 * Server-authoritative answer verification, per-sport stat persistence, and shared XP awarding.
 * ALWAYS uses `pending.sport` from server memory (never trusts client-provided sport).
 */
router.post("/verify-answer", optionalAuth, async (req, res) => {
  const { questionId, selectedOptionId } = req.body || {};

  if (!questionId || typeof questionId !== "string") {
    return res.status(400).json({ error: "questionId is required." });
  }

  const pending = pendingQuestions.get(questionId);
  if (!pending || pending.expiresAt <= Date.now()) {
    pendingQuestions.delete(questionId);
    return res.status(404).json({ error: "Question not found, already answered, or expired." });
  }

  // Ensure question belongs to the same user (prevents cross-user token theft)
  if (pending.userId !== null && (!req.user || req.user.id !== pending.userId)) {
    return res.status(403).json({ error: "Forbidden: Question belongs to another user." });
  }

  // Strictly one-time use: remove immediately before any async DB calls (prevents parallel replay!)
  pendingQuestions.delete(questionId);

  // Authoritative sport from stored question (ignores any ?sport= or body.sport from client)
  const sport = pending.sport || DEFAULT_SPORT;

  const now = Date.now();
  const startTs = pending.startedAt || pending.createdAt;
  const elapsedSec = Math.max(0, Math.round((now - startTs) / 1000));
  const secondsSpent = Math.min(pending.maxTime, elapsedSec);
  const timeRemaining = Math.max(0, pending.maxTime - secondsSpent);

  const timedOut = selectedOptionId == null || elapsedSec > pending.maxTime + 3;
  const isCorrect = !timedOut && Number(selectedOptionId) === Number(pending.correctId);

  try {
    const database = await db.getDB();
    const userId = req.user ? req.user.id : null;

    // ─── SINGLEPLAYER MODE ───────────────────────────────────────────────
    if (pending.mode === "singleplayer") {
      const session = pending.sessionId ? gameSessions.get(pending.sessionId) : null;
      if (session) {
        session.activeQuestionId = null;
        session.updatedAt = now;
      }

      let streak = session ? session.streak : 0;
      let lives = session ? session.lives : 0;
      let xpResult = null;
      let newHighScore = false;
      let highScore = null;

      if (isCorrect) {
        streak += 1;
        if (session) {
          session.streak = streak;
          if (streak % 5 === 0) {
            session.lives = Math.min(3, session.lives + 1);
          }
          lives = session.lives;
        }

        if (userId) {
          const earnedXP = calculateServerXP({
            mode: "singleplayer",
            difficulty: pending.difficulty || "normal",
            timeRemaining,
            maxTime: 15,
            streak,
          });
          xpResult = await awardServerXP(database, userId, earnedXP);
          if (session && xpResult) {
            if (session.runStartXP === null) session.runStartXP = xpResult.oldXP;
            session.accumulatedXP += earnedXP;
            session.latestXPState = xpResult;
          }

          // Persist per-sport singleplayer highscore exclusively in user_sport_stats
          const prevStats = await db.getUserSportStats(database, userId, sport);
          const prevHigh = prevStats.singleplayer_highscore || 0;
          if (streak > prevHigh) {
            await database.run(
              `INSERT INTO user_sport_stats (user_id, sport, singleplayer_highscore)
               VALUES (?, ?, ?)
               ON CONFLICT (user_id, sport) DO UPDATE
               SET singleplayer_highscore = GREATEST(user_sport_stats.singleplayer_highscore, EXCLUDED.singleplayer_highscore)`,
              [userId, sport, streak]
            );
            newHighScore = true;
            highScore = streak;
          } else {
            highScore = prevHigh;
          }
        }
      } else {
        if (session) {
          session.lives = Math.max(0, session.lives - 1);
          lives = session.lives;
        }
      }

      const gameOver = lives <= 0;
      let runXPResult = null;
      const accumulatedXP = session ? session.accumulatedXP : 0;

      if (gameOver && session) {
        if (session.accumulatedXP > 0 && session.latestXPState && session.runStartXP !== null) {
          const oldLevel = Math.floor(session.runStartXP / 100) + 1;
          runXPResult = {
            xpAwarded: session.accumulatedXP,
            oldXP: session.runStartXP,
            newXP: session.latestXPState.newXP,
            oldLevel,
            newLevel: session.latestXPState.newLevel,
            leveledUp: session.latestXPState.newLevel > oldLevel,
          };
        }
        gameSessions.delete(session.id);
      }

      return res.json({
        isCorrect,
        timedOut,
        correctAnswer: pending.correctAnswer,
        commonPlayersDetails: pending.commonPlayersDetails || [],
        streak,
        lives,
        gameOver,
        newHighScore,
        highScore,
        accumulatedXP,
        xpResult,
        runXPResult,
      });
    }

    // ─── CAREER PUZZLE MODE ──────────────────────────────────────────────
    if (pending.mode === "puzzle") {
      const session = pending.sessionId ? gameSessions.get(pending.sessionId) : null;
      if (session) {
        session.activeQuestionId = null;
        session.updatedAt = now;
      }

      let streak = session ? session.streak : 0;
      let bestStreak = null;
      let newRecord = false;
      let xpResult = null;

      if (isCorrect) {
        streak += 1;
        if (session) session.streak = streak;

        if (userId) {
          const earnedXP = calculateServerXP({ mode: "puzzle" });
          xpResult = await awardServerXP(database, userId, earnedXP);

          const prevStats = await db.getUserSportStats(database, userId, sport);
          const prevBest = prevStats.puzzle_best_streak || 0;
          if (streak > prevBest) {
            await database.run(
              `INSERT INTO user_sport_stats (user_id, sport, puzzle_best_streak)
               VALUES (?, ?, ?)
               ON CONFLICT (user_id, sport) DO UPDATE
               SET puzzle_best_streak = GREATEST(user_sport_stats.puzzle_best_streak, EXCLUDED.puzzle_best_streak)`,
              [userId, sport, streak]
            );
            newRecord = true;
            bestStreak = streak;
          } else {
            bestStreak = prevBest;
          }
        }
      } else {
        streak = 0;
        if (session) session.streak = 0;
      }

      return res.json({
        isCorrect,
        timedOut,
        correctAnswer: pending.correctAnswer,
        streak,
        bestStreak,
        newRecord,
        xpResult,
      });
    }

    // ─── DAILY CHALLENGE MODE ────────────────────────────────────────────
    if (pending.mode === "daily") {
      const attemptResult = timedOut ? "TIMEOUT" : isCorrect ? "CORRECT" : "INCORRECT";
      let xpResult = null;
      let alreadyRecorded = false;

      if (userId && pending.date) {
        const today = new Date().toLocaleDateString("en-CA");
        const isTodayChallenge = pending.date === today;

        // Atomic unique-key insert per (user_id, sport, date)
        const inserted = await database.get(
          `INSERT INTO user_daily_attempts (user_id, sport, date, result, selected_option_id, seconds_spent)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id, sport, date) DO NOTHING
           RETURNING user_id`,
          [
            userId,
            sport,
            pending.date,
            attemptResult,
            selectedOptionId != null ? Number(selectedOptionId) : null,
            secondsSpent,
          ]
        );

        if (inserted) {
          if (attemptResult === "CORRECT" && isTodayChallenge) {
            const earnedXP = calculateServerXP({
              mode: "daily",
              timeRemaining,
              maxTime: 30,
            });
            xpResult = await awardServerXP(database, userId, earnedXP);
          }
        } else {
          alreadyRecorded = true;
        }
      }

      return res.json({
        isCorrect,
        timedOut,
        result: attemptResult,
        secondsSpent,
        correctAnswer: pending.correctAnswer,
        commonPlayersDetails: pending.commonPlayersDetails || [],
        xpResult,
        alreadyRecorded,
      });
    }

    return res.status(400).json({ error: "Unknown question mode." });
  } catch (err) {
    console.error("[Verify Answer] Server error:", err);
    return res.status(500).json({ error: "Failed to verify answer." });
  }
});

router.warmupQuestionPools = warmupQuestionPools;
router.resetInMemoryStores = resetInMemoryStores;
router.generateQuestionFromDB = generateQuestionFromDB;

module.exports = router;
