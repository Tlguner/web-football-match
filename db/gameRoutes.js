const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const db = require('./db');
const { optionalAuth } = require('./authMiddleware');

// ─── Server-Authoritative Question & Session Stores ──────────────────────────
// Answers NEVER leave the server until verified; every questionId is one-time use.
const pendingQuestions = new Map(); // questionId -> { mode, correctId, correctAnswer, ... }
const gameSessions = new Map();     // sessionId  -> { mode, userId, lives, streak, ... }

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

/**
 * Server-side XP calculator (Single Source of Truth — client cannot influence XP).
 */
function calculateServerXP({ mode, difficulty = 'normal', timeRemaining = 0, maxTime = 15, streak = 0 }) {
  if (mode === 'puzzle') {
    return 10;
  }

  let base = 10;
  if (mode === 'singleplayer') {
    if (difficulty === 'hard') base = 20;
    else if (difficulty === 'normal') base = 15;
    else base = 10;
  } else if (mode === 'daily') {
    base = 15;
  }

  const speedBonus = timeRemaining >= Math.ceil(maxTime * (2 / 3)) ? 5 : 0;

  let streakBonus = 0;
  if (mode === 'singleplayer') {
    if (streak >= 10) streakBonus = 10;
    else if (streak >= 5) streakBonus = 5;
  }

  return base + speedBonus + streakBonus;
}

/**
 * Atomically awards XP and recalculates level in PostgreSQL.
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
 * GET /api/game/singleplayer/question
 * Fetches a random player who played for at least 2 teams,
 * then retrieves those two teams and generates multiple choice options.
 */
const questionPools = {
  easy: [],
  normal: [],
  hard: []
};

const POOL_TARGET_SIZE = 15;

// Sliding window of recently used team IDs — prevents same teams repeating
const recentTeamIds = { easy: [], normal: [], hard: [] };
const MAX_RECENT_TEAMS = { easy: 8, normal: 14, hard: 14 };

function recordRecentTeams(difficulty, id1, id2) {
  const arr = recentTeamIds[difficulty];
  arr.push(id1, id2);
  const max = MAX_RECENT_TEAMS[difficulty] || 14;
  while (arr.length > max) arr.shift();
}

// Sliding window of recently used correct player IDs — prevents same answers repeating
const recentPlayerIds = { easy: [], normal: [], hard: [] };
const MAX_RECENT_PLAYERS = 15;

function recordRecentPlayer(difficulty, playerId) {
  const arr = recentPlayerIds[difficulty];
  arr.push(playerId);
  while (arr.length > MAX_RECENT_PLAYERS) arr.shift();
}

// Core helper to generate a question directly from database queries
async function generateQuestionFromDB(difficulty, excludedPlayerIds = []) {
  const database = await db.getDB();
  let playerId;
  let team1Id;
  let team2Id;

  const easyLeagues = [
    'English Premier League', 
    'Spanish La Liga', 
    'Italian Serie A', 
    'German Bundesliga', 
    'French Ligue 1'
  ];

  const normalLeagues = [
    ...easyLeagues,
    'Saudi Pro League', 
    'Major League Soccer (MLS)', 
    'Dutch Eredivisie', 
    'Portuguese Primeira Liga', 
    'Turkish Süper Lig'
  ];

  // Easy mode: only these globally iconic clubs — guarantees recognizable players as answers
  // Names must match EXACTLY as stored in the Kaggle-imported game.db
  const eliteClubs = [
    'Real Madrid',
    'Barcelona',
    'Manchester United Football Club',
    'Manchester City Football Club',
    'Liverpool',
    'Chelsea',
    'Arsenal',
    'Tottenham Hotspur Football Club',
    'Bayern Munich',
    'Borussia Dortmund',
    'Juventus',
    'AC Milan',
    'Football Club Internazionale Milano S.p.A.',
    'Paris Saint-Germain Football Club',
    'Club Atlético de Madrid S.A.D.',
    'Sevilla Fútbol Club S.A.D.',
    'Bayer 04 Leverkusen Fußball',
    'Benfica',
    'Futebol Clube do Porto',
    'Borussia Verein für Leibesübungen 1900 Mönchengladbach'
  ];

  if (difficulty === 'easy') {
    // Easy mode: pick ONLY from elite clubs — common players will always be famous names
    const excEasy = recentTeamIds.easy;
    const excEasyClause = excEasy.length > 0
      ? `AND t.id NOT IN (${excEasy.map(() => '?').join(',')})`
      : '';

    // Step 1: Random pivot from elite clubs, skipping recently used
    const pivot = await database.get(`
      SELECT t.id
      FROM teams t
      WHERE t.name IN (${eliteClubs.map(() => '?').join(',')})
      ${excEasyClause}
      ORDER BY RANDOM()
      LIMIT 1
    `, [...eliteClubs, ...excEasy]);

    if (!pivot) return null;

    // Exclude recently used teams from being the partner as well
    const excEasyPartnerClause = excEasy.length > 0
      ? `AND t2.id NOT IN (${excEasy.map(() => '?').join(',')})`
      : '';

    // Step 2: Find a partner elite club with >= 2 common players (lower threshold since all are famous)
    let partner = await database.get(`
      SELECT pt2.team_id, COUNT(*) as common_count
      FROM player_teams pt1
      JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE pt1.team_id = ?
        AND t2.name IN (${eliteClubs.map(() => '?').join(',')})
        ${excEasyPartnerClause}
      GROUP BY pt2.team_id
      HAVING COUNT(*) >= 2
      ORDER BY RANDOM()
      LIMIT 1
    `, [pivot.id, pivot.id, ...eliteClubs, ...excEasy]);

    if (!partner) {
      // Fallback: Try without excluding partner if too strict
      partner = await database.get(`
        SELECT pt2.team_id, COUNT(*) as common_count
        FROM player_teams pt1
        JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
        JOIN teams t2 ON pt2.team_id = t2.id
        WHERE pt1.team_id = ?
          AND t2.name IN (${eliteClubs.map(() => '?').join(',')})
        GROUP BY pt2.team_id
        HAVING COUNT(*) >= 2
        ORDER BY RANDOM()
        LIMIT 1
      `, [pivot.id, pivot.id, ...eliteClubs]);
    }

    if (!partner) return null;

    team1Id = pivot.id;
    team2Id = partner.team_id;
    recordRecentTeams('easy', team1Id, team2Id);

  } else if (difficulty === 'normal') {
    // Step 1: Pick a random pivot team from normal leagues, excluding recently used
    const excNorm = recentTeamIds.normal;
    const excNormClause = excNorm.length > 0
      ? `AND t.id NOT IN (${excNorm.map(() => '?').join(',')})`
      : '';

    const pivot = await database.get(`
      SELECT t.id
      FROM teams t
      WHERE t.league IN (${normalLeagues.map(() => '?').join(',')})
      ${excNormClause}
      ORDER BY RANDOM()
      LIMIT 1
    `, [...normalLeagues, ...excNorm]);

    if (!pivot) return null;

    // Exclude recently used teams from being the partner as well
    const excNormPartnerClause = excNorm.length > 0
      ? `AND t2.id NOT IN (${excNorm.map(() => '?').join(',')})`
      : '';

    // [B-lite] Find a partner team with >= 2 common players
    let partner = await database.get(`
      SELECT pt2.team_id, COUNT(*) as common_count
      FROM player_teams pt1
      JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE pt1.team_id = ?
        AND t2.league IN (${normalLeagues.map(() => '?').join(',')})
        ${excNormPartnerClause}
      GROUP BY pt2.team_id
      HAVING COUNT(*) >= 2
      ORDER BY RANDOM()
      LIMIT 1
    `, [pivot.id, pivot.id, ...normalLeagues, ...excNorm]);

    if (!partner) {
      // Fallback: Try without excluding partner if too strict
      partner = await database.get(`
        SELECT pt2.team_id, COUNT(*) as common_count
        FROM player_teams pt1
        JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
        JOIN teams t2 ON pt2.team_id = t2.id
        WHERE pt1.team_id = ?
          AND t2.league IN (${normalLeagues.map(() => '?').join(',')})
        GROUP BY pt2.team_id
        HAVING COUNT(*) >= 2
        ORDER BY RANDOM()
        LIMIT 1
      `, [pivot.id, pivot.id, ...normalLeagues]);
    }

    if (!partner) return null;

    team1Id = pivot.id;
    team2Id = partner.team_id;
    recordRecentTeams('normal', team1Id, team2Id);

  } else {
    // Hard mode (unrestricted random — any player with 2+ teams)
    const randomPlayerRow = await database.get(`
      SELECT player_id, COUNT(team_id) AS team_count 
      FROM player_teams 
      GROUP BY player_id 
      HAVING COUNT(team_id) >= 2 
      ORDER BY RANDOM() 
      LIMIT 1
    `);
    
    if (!randomPlayerRow) return null;
    playerId = randomPlayerRow.player_id;
    
    const playerTeams = await database.all(`
      SELECT team_id FROM player_teams WHERE player_id = ?
    `, [playerId]);
    
    const shuffledTeams = playerTeams.sort(() => 0.5 - Math.random());
    team1Id = shuffledTeams[0].team_id;
    team2Id = shuffledTeams[1].team_id;
  }

  // Fetch details for both teams
  const team1 = await database.get("SELECT id, COALESCE(display_name, name) as name, league FROM teams WHERE id = ?", [team1Id]);
  const team2 = await database.get("SELECT id, COALESCE(display_name, name) as name, league FROM teams WHERE id = ?", [team2Id]);
  
  if (!team1 || !team2) return null;
  
  // Fetch all common players who played for both teams
  const commonPlayers = await database.all(`
    SELECT p.id, p.name, p.country, p.position, p.market_value 
    FROM players p
    JOIN player_teams pt1 ON p.id = pt1.player_id
    JOIN player_teams pt2 ON p.id = pt2.player_id
    WHERE pt1.team_id = ? AND pt2.team_id = ?
  `, [team1Id, team2Id]);
  
  if (commonPlayers.length === 0) return null;
 
  // Filter common players based on difficulty to keep them famous on Easy/Normal
  let eligibleCommon = [];
  if (difficulty === 'easy') {
    eligibleCommon = commonPlayers.filter(p => (p.market_value || 0) >= 40000000);
    if (eligibleCommon.length === 0) {
      eligibleCommon = commonPlayers.filter(p => (p.market_value || 0) >= 20000000);
    }
    if (eligibleCommon.length === 0) {
      eligibleCommon = commonPlayers.filter(p => (p.market_value || 0) >= 10000000);
    }
    if (eligibleCommon.length === 0) {
      eligibleCommon = commonPlayers.filter(p => (p.market_value || 0) >= 5000000);
    }
  } else if (difficulty === 'normal') {
    eligibleCommon = commonPlayers.filter(p => (p.market_value || 0) >= 20000000 && (p.market_value || 0) < 40000000);
    if (eligibleCommon.length === 0) {
      eligibleCommon = commonPlayers.filter(p => (p.market_value || 0) >= 10000000);
    }
    if (eligibleCommon.length === 0) {
      eligibleCommon = commonPlayers.filter(p => (p.market_value || 0) >= 5000000);
    }
  } else {
    eligibleCommon = commonPlayers.filter(p => (p.market_value || 0) < 20000000);
  }
  
  if (eligibleCommon.length === 0) {
    eligibleCommon = commonPlayers;
  }
 
  // Fetch realistic distractors (played for team1 or team2, but not both)
  let distractors = [];
  if (difficulty === 'easy') {
    distractors = await database.all(`
      SELECT id, name, country, position, market_value
      FROM (
        SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value
        FROM players p
        JOIN player_teams pt ON p.id = pt.player_id
        WHERE (pt.team_id = ? OR pt.team_id = ?)
          AND p.market_value >= 40000000
          AND p.id NOT IN (
            SELECT player_id FROM player_teams WHERE team_id = ?
            INTERSECT
            SELECT player_id FROM player_teams WHERE team_id = ?
          )
      ) sub
      ORDER BY RANDOM()
      LIMIT 3
    `, [team1Id, team2Id, team1Id, team2Id]);
  } else if (difficulty === 'normal') {
    distractors = await database.all(`
      SELECT id, name, country, position, market_value
      FROM (
        SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value
        FROM players p
        JOIN player_teams pt ON p.id = pt.player_id
        WHERE (pt.team_id = ? OR pt.team_id = ?)
          AND p.market_value >= 20000000 AND p.market_value < 40000000
          AND p.id NOT IN (
            SELECT player_id FROM player_teams WHERE team_id = ?
            INTERSECT
            SELECT player_id FROM player_teams WHERE team_id = ?
          )
      ) sub
      ORDER BY RANDOM()
      LIMIT 3
    `, [team1Id, team2Id, team1Id, team2Id]);
  } else {
    distractors = await database.all(`
      SELECT id, name, country, position, market_value
      FROM (
        SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value
        FROM players p
        JOIN player_teams pt ON p.id = pt.player_id
        WHERE (pt.team_id = ? OR pt.team_id = ?)
          AND p.market_value < 20000000
          AND p.id NOT IN (
            SELECT player_id FROM player_teams WHERE team_id = ?
            INTERSECT
            SELECT player_id FROM player_teams WHERE team_id = ?
          )
      ) sub
      ORDER BY RANDOM()
      LIMIT 3
    `, [team1Id, team2Id, team1Id, team2Id]);
  }
 
  // Fallback: if not enough high value distractors from the teams, relax threshold and prioritize higher values
  if (distractors.length < 3) {
    const needed = 3 - distractors.length;
    const existingIds = distractors.map(d => d.id);
    const placeholders = existingIds.length > 0 ? existingIds.map(() => "?").join(",") : "0";
 
    const orderClause = difficulty === 'hard' ? "p.market_value ASC" : "p.market_value DESC";
    const valueFilterClause = difficulty === 'hard' ? "AND p.market_value < 20000000" : "";
 
    const fallbackDistractors = await database.all(`
      SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value
      FROM players p
      JOIN player_teams pt ON p.id = pt.player_id
      WHERE (pt.team_id = ? OR pt.team_id = ?)
        AND p.id NOT IN (${placeholders})
        ${valueFilterClause}
        AND p.id NOT IN (
          SELECT player_id FROM player_teams WHERE team_id = ?
          INTERSECT
          SELECT player_id FROM player_teams WHERE team_id = ?
        )
      ORDER BY ${orderClause}
      LIMIT ?
    `, [team1Id, team2Id, ...existingIds, team1Id, team2Id, needed]);
 
    distractors = distractors.concat(fallbackDistractors);
  }
 
  // Extreme fallback: if still not enough distractors (rarely happens), pull completely random players matching difficulty
  if (distractors.length < 3) {
    const remainingNeeded = 3 - distractors.length;
    const commonPlayerIds = commonPlayers.map(p => p.id);
    const distractorIds = distractors.map(p => p.id);
    const combinedExcluded = commonPlayerIds.concat(distractorIds);
    const placeholders = combinedExcluded.map(() => "?").join(",");
 
    let randomFallback;
    if (difficulty === 'easy') {
      randomFallback = await database.all(`
        SELECT id, name, country, position, market_value
        FROM (
          SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value 
          FROM players p
          JOIN player_teams pt ON p.id = pt.player_id
          WHERE p.id NOT IN (${placeholders || "0"}) 
            AND p.market_value >= 25000000
        ) sub
        ORDER BY RANDOM() 
        LIMIT ?
      `, [...combinedExcluded, remainingNeeded]);
    } else if (difficulty === 'normal') {
      randomFallback = await database.all(`
        SELECT id, name, country, position, market_value
        FROM (
          SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value 
          FROM players p
          JOIN player_teams pt ON p.id = pt.player_id
          WHERE p.id NOT IN (${placeholders || "0"}) 
            AND p.market_value >= 10000000 AND p.market_value < 40000000
        ) sub
        ORDER BY RANDOM() 
        LIMIT ?
      `, [...combinedExcluded, remainingNeeded]);
    } else {
      randomFallback = await database.all(`
        SELECT id, name, country, position, market_value 
        FROM players 
        WHERE id NOT IN (${placeholders || "0"}) 
          AND market_value < 20000000
        ORDER BY RANDOM() 
        LIMIT ?
      `, [...combinedExcluded, remainingNeeded]);
    }
  
    distractors = distractors.concat(randomFallback);
  }

  // Form options (1 correct answer + 3 distractors)
  let correctAnswer;
  const excPlayers = (recentPlayerIds[difficulty] || []).concat(excludedPlayerIds);
  let availableCommon = eligibleCommon.filter(p => !excPlayers.includes(p.id));
  if (availableCommon.length === 0) {
    availableCommon = eligibleCommon;
  }

  if (difficulty === 'easy' && availableCommon.length > 1) {
    const popularityRows = await database.all(`
      SELECT player_id, COUNT(team_id) as team_count
      FROM player_teams
      WHERE player_id IN (${availableCommon.map(() => "?").join(",")})
      GROUP BY player_id
      ORDER BY team_count DESC
    `, availableCommon.map(p => p.id));

    const topCount = Math.max(1, Math.ceil(popularityRows.length / 2));
    const popularIds = new Set(popularityRows.slice(0, topCount).map(r => r.player_id));
    const popularPlayers = availableCommon.filter(p => popularIds.has(p.id));
    correctAnswer = popularPlayers[Math.floor(Math.random() * popularPlayers.length)];
  } else {
    correctAnswer = availableCommon[Math.floor(Math.random() * availableCommon.length)];
  }

  recordRecentPlayer(difficulty, correctAnswer.id);

  const options = [correctAnswer, ...distractors].sort(() => 0.5 - Math.random());
  
  return {
    team1,
    team2,
    options: options.map(o => ({ id: o.id, name: o.name, country: o.country, position: o.position, market_value: o.market_value })),
    correctAnswer: { id: correctAnswer.id, name: correctAnswer.name },
    commonPlayersDetails: commonPlayers.map(p => ({
      id: p.id,
      name: p.name,
      country: p.country,
      position: p.position,
      market_value: p.market_value
    }))
  };
}

/**
 * Register a question in server-side memory and return ONLY safe public fields (no answer!).
 */
function registerPendingQuestion({
  mode,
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
    difficulty,
    date,
    sessionId,
    userId,
    correctId,
    correctAnswer,
    commonPlayersDetails,
    maxTime,
    createdAt: Date.now(),
    startedAt: mode === 'daily' ? null : Date.now(),
    expiresAt: Date.now() + ttlMs,
    publicPayload,
  });

  return { questionId, publicPayload };
}

// Background replenisher helper
async function replenishPool(difficulty) {
  try {
    const q = await generateQuestionFromDB(difficulty);
    if (q) {
      questionPools[difficulty].push(q);
    }
  } catch (err) {
    console.error(`[Question Cache] Failed to generate background question for ${difficulty}:`, err);
  }
}

// Background thread worker: Pre-populate cache pool lazily shortly after startup
if (process.env.DATABASE_URL) {
  setTimeout(async () => {
    try {
      console.log("[Question Cache] Warming up in-memory singleplayer question pools...");
      for (let i = 0; i < 5; i++) {
        await replenishPool('easy');
        await replenishPool('normal');
        await replenishPool('hard');
      }
    } catch (err) {
      console.error("[Question Cache] Warmup failed:", err);
    }
  }, 3000).unref();
}

/**
 * GET /api/game/singleplayer/question
 * Starts or continues a server-tracked singleplayer run and returns a question WITHOUT the answer.
 */
router.get('/singleplayer/question', optionalAuth, async (req, res) => {
  try {
    const rawDiff = String(req.query.difficulty || 'hard').toLowerCase();
    const difficulty = ['easy', 'normal', 'hard'].includes(rawDiff) ? rawDiff : 'hard';
    const userId = req.user ? req.user.id : null;
    const requestedSessionId = req.query.sessionId ? String(req.query.sessionId) : null;
    const forceNewSession = req.query.newSession === '1' || req.query.newSession === 'true';

    let session = null;
    if (!forceNewSession && requestedSessionId && gameSessions.has(requestedSessionId)) {
      const existing = gameSessions.get(requestedSessionId);
      if (
        existing.mode === 'singleplayer' &&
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
        mode: 'singleplayer',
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

    // Retrieve from pool
    let question = questionPools[difficulty].pop();

    // Trigger async replenishment in background if pool is running low
    if (questionPools[difficulty].length < POOL_TARGET_SIZE) {
      replenishPool(difficulty);
    }

    // Fallback if pool is empty
    if (!question) {
      question = await generateQuestionFromDB(difficulty);
    }

    if (!question) {
      return res.status(500).json({ error: "Failed to generate singleplayer question." });
    }

    const { questionId, publicPayload } = registerPendingQuestion({
      mode: 'singleplayer',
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

// NOTE: Client-submitted /singleplayer/highscore and /puzzle/best-streak endpoints were removed.
// Highscores and streaks are now tracked and persisted exclusively server-side inside /verify-answer.

/**
 * GET /api/game/daily/archive
 * Returns list of all generated challenge dates.
 */
router.get('/daily/archive', async (req, res) => {
  try {
    const database = await db.getDB();
    const rows = await database.all('SELECT date FROM daily_challenges ORDER BY date DESC');
    return res.json({ dates: rows.map(r => r.date) });
  } catch (err) {
    console.error("Error fetching daily challenge archive:", err);
    return res.status(500).json({ error: "Failed to fetch archive." });
  }
});

/**
 * GET /api/game/daily/history
 * Returns the authenticated user's daily challenge attempts from PostgreSQL (syncs Web + Mobile calendars).
 */
router.get('/daily/history', optionalAuth, async (req, res) => {
  if (!req.user) {
    return res.json({ attempts: {} });
  }

  try {
    const database = await db.getDB();
    const rows = await database.all(
      'SELECT date, result, selected_option_id, seconds_spent FROM user_daily_attempts WHERE user_id = ? ORDER BY date DESC',
      [req.user.id]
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
 */
router.post('/daily/start', optionalAuth, (req, res) => {
  const { questionId } = req.body || {};
  if (!questionId) {
    return res.status(400).json({ error: "questionId is required." });
  }

  const pending = pendingQuestions.get(questionId);
  if (!pending || pending.mode !== 'daily' || pending.expiresAt <= Date.now()) {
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
 * Returns the cached daily challenge for a specific date (or today), or generates a new one.
 * Answers are withheld until verified; if the authenticated user already played this date, returns their recorded result.
 */
router.get('/daily', optionalAuth, async (req, res) => {
  try {
    const database = await db.getDB();
    const userId = req.user ? req.user.id : null;

    // Calculate today's date in YYYY-MM-DD
    const today = new Date().toLocaleDateString('en-CA');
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

    // Load or generate challenge payload for targetDate
    let payload = null;
    const challengeRow = await database.get('SELECT * FROM daily_challenges WHERE date = ?', [targetDate]);

    if (challengeRow) {
      payload = JSON.parse(challengeRow.options_json);
      payload.date = targetDate;
    } else {
      const recentDailies = await database.all('SELECT player_id FROM daily_challenges ORDER BY date DESC LIMIT 30');
      const excludedPlayerIds = recentDailies.map(row => row.player_id).filter(id => id != null);

      const question = await generateQuestionFromDB('normal', excludedPlayerIds);
      if (!question) {
        return res.status(500).json({ error: "Failed to generate daily challenge." });
      }
      question.date = targetDate;

      try {
        await database.run(`
          INSERT INTO daily_challenges (date, team1_id, team2_id, player_id, options_json)
          VALUES (?, ?, ?, ?, ?)
        `, [
          targetDate,
          question.team1.id,
          question.team2.id,
          question.correctAnswer.id,
          JSON.stringify(question)
        ]);
        payload = question;
      } catch (insertErr) {
        const existing = await database.get('SELECT * FROM daily_challenges WHERE date = ?', [targetDate]);
        if (existing) {
          payload = JSON.parse(existing.options_json);
          payload.date = targetDate;
        } else {
          throw insertErr;
        }
      }
    }

    // If authenticated user already completed this date on any device, return their saved attempt directly
    if (userId) {
      const existingAttempt = await database.get(
        'SELECT result, selected_option_id, seconds_spent FROM user_daily_attempts WHERE user_id = ? AND date = ?',
        [userId, targetDate]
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
      mode: 'daily',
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

function mapTransferTeamName(name) {
  if (!name) return '';
  const clean = name.trim().toLowerCase();
  
  if (clean.startsWith('paris sg') || clean === 'psg' || clean.startsWith('paris saint-germain')) {
    return 'paris saint-germain';
  }
  if (clean === 'man utd' || clean === 'manchester utd' || clean.startsWith('manchester united')) {
    return 'manchester united';
  }
  if (clean === 'man city' || clean === 'manchester city') {
    return 'manchester city';
  }
  if (clean === 'leeds' || clean === 'leeds united') {
    return 'leeds united';
  }
  if (clean === 'newcastle' || clean === 'newcastle united') {
    return 'newcastle united';
  }
  if (clean === 'west brom' || clean === 'west bromwich') {
    return 'west bromwich albion';
  }
  if (clean === 'bayern' || clean === 'bayern munich' || clean === 'bayern munchen') {
    return 'bayern munich';
  }
  if (clean === 'atletico' || clean === 'atletico madrid') {
    return 'atletico madrid';
  }
  if (clean === 'inter' || clean === 'inter milan' || clean === 'internazionale') {
    return 'internazionale';
  }
  if (clean === 'spurs' || clean === 'tottenham') {
    return 'tottenham';
  }
  if (clean === 'sporting') {
    return 'sporting cp';
  }
  if (clean === 'bilbao' || clean === 'athletic bilbao') {
    return 'athletic bilbao';
  }
  if (clean === 'gladbach' || clean === 'monchengladbach') {
    return 'borussia monchengladbach';
  }
  if (clean === 'basel' || clean === 'fc basel') {
    return 'basel';
  }
  return clean;
}

/**
 * GET /api/game/puzzle/question
 * Generates a career path puzzle question and stores the answer server-side.
 */
router.get('/puzzle/question', optionalAuth, async (req, res) => {
  try {
    const database = await db.getDB();
    const userId = req.user ? req.user.id : null;
    const requestedSessionId = req.query.sessionId ? String(req.query.sessionId) : null;
    const forceNewSession = req.query.newSession === '1' || req.query.newSession === 'true';

    let session = null;
    if (!forceNewSession && requestedSessionId && gameSessions.has(requestedSessionId)) {
      const existing = gameSessions.get(requestedSessionId);
      if (existing.mode === 'puzzle' && existing.userId === userId) {
        session = existing;
      }
    }

    if (!session) {
      const newSessionId = crypto.randomUUID();
      session = {
        id: newSessionId,
        mode: 'puzzle',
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

      // Expired or abandoned unanswered puzzle resets streak to 0
      pendingQuestions.delete(session.activeQuestionId);
      session.activeQuestionId = null;
      session.streak = 0;
    }
    const ignoreList = new Set([
      'without club', 'retired', 'unknown', 'own youth', 'own youth', 'youth', 'own u19', 'own u17', 'career break', 'disqualification', 'ban', 'suspended'
    ]);
    
    const cleanName = (name) => {
      if (!name) return '';
      const trimmed = name.trim();
      const lower = trimmed.toLowerCase();
      if (ignoreList.has(lower) || 
          lower.includes('academy') || 
          lower.includes('acad') || 
          lower.includes('school') || 
          lower.includes('jugend') || 
          lower.includes('jgd') || 
          lower.includes('yth') || 
          lower.includes('under-') || 
          lower.includes('u-') || 
          lower.includes('u19') || 
          lower.includes('u17') || 
          lower.includes('u18') || 
          lower.includes('u20') || 
          lower.includes('u21') || 
          lower.includes('sub-') || 
          lower.includes('junior') || 
          lower.includes('b-team') || 
          lower.includes('reserves') || 
          lower.includes('ii') || 
          lower.includes('second team')) {
        return '';
      }
      return trimmed.replace(/\s*\(\d+\)\s*$/, '').trim();
    };

    let maxRetries = 15;
    while (maxRetries > 0) {
      maxRetries--;
      
      // Select a random famous player who has at least 3 distinct destination teams in player_transfers
      const randomPlayer = await database.get(`
        SELECT p.id, p.name, p.country, p.position 
        FROM players p
        JOIN player_transfers pt ON p.id = pt.player_id
        WHERE p.market_value >= 15000000
        GROUP BY p.id
        HAVING COUNT(DISTINCT pt.to_team_name) >= 3
        ORDER BY RANDOM()
        LIMIT 1
      `);

      if (!randomPlayer) continue;

      // Get transfers ordered chronologically
      const transfers = await database.all(`
        SELECT from_team_name, to_team_name, transfer_date, season_name 
        FROM player_transfers 
        WHERE player_id = ? 
        ORDER BY transfer_date ASC
      `, [randomPlayer.id]);

      if (!transfers || transfers.length === 0) continue;

      // Build chronological path
      const clubs = [];
      for (const tr of transfers) {
        const from = cleanName(tr.from_team_name);
        const to = cleanName(tr.to_team_name);

        if (from) {
          if (clubs.length === 0) clubs.push(from);
        }
        if (to) {
          if (clubs.length === 0) {
            clubs.push(to);
          } else if (clubs[clubs.length - 1] !== to) {
            clubs.push(to);
          }
        }
      }

      if (clubs.length < 3) continue;

      // Find which clubs in the path exist in our teams table and build path objects with leagues
      const validHiddenOptions = [];
      const pathWithLeagues = [];
      for (let i = 0; i < clubs.length; i++) {
        const clubName = clubs[i];
        const resolvedName = mapTransferTeamName(clubName);
        const dbTeam = await database.get(`
          SELECT id, COALESCE(display_name, name) as name, league 
          FROM teams 
          WHERE LOWER(name) = LOWER(?) 
             OR LOWER(display_name) = LOWER(?)
             OR LOWER(name) LIKE '%' || ? || '%'
             OR LOWER(display_name) LIKE '%' || ? || '%'
             OR ? LIKE '%' || LOWER(name) || '%'
             OR ? LIKE '%' || LOWER(display_name) || '%'
          LIMIT 1
        `, [clubName, clubName, resolvedName, resolvedName, resolvedName, resolvedName]);
        
        if (dbTeam) {
          validHiddenOptions.push({ index: i, dbTeam });
          pathWithLeagues.push({ name: dbTeam.name, league: dbTeam.league });
        } else {
          pathWithLeagues.push({ name: clubName, league: null });
        }
      }

      if (validHiddenOptions.length === 0) continue;

      // Pick one random team in the path to hide
      const selected = validHiddenOptions[Math.floor(Math.random() * validHiddenOptions.length)];
      const correctAnswer = selected.dbTeam;

      // Build the path with '?'
      const pathCopy = [...pathWithLeagues];
      pathCopy[selected.index] = { name: '?', league: null };

      // Fetch 3 random distractors from the teams table
      const distractors = await database.all(`
        SELECT id, COALESCE(display_name, name) as name, league 
        FROM teams 
        WHERE id != ? 
        ORDER BY RANDOM() 
        LIMIT 3
      `, [correctAnswer.id]);

      const options = [
        { id: correctAnswer.id, name: correctAnswer.name, league: correctAnswer.league },
        ...distractors.map(d => ({ id: d.id, name: d.name, league: d.league }))
      ].sort(() => 0.5 - Math.random());

      const { questionId, publicPayload } = registerPendingQuestion({
        mode: 'puzzle',
        sessionId: session.id,
        userId,
        correctId: correctAnswer.id,
        correctAnswer: { id: correctAnswer.id, name: correctAnswer.name, league: correctAnswer.league },
        maxTime: 30,
        publicFields: {
          playerName: randomPlayer.name,
          playerPosition: randomPlayer.position,
          playerCountry: randomPlayer.country,
          path: pathCopy,
          options: options,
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
 * Server-authoritative answer verification, streak/highscore persistence, and XP awarding.
 * Consumes questionId once so replay attacks are impossible.
 */
router.post('/verify-answer', optionalAuth, async (req, res) => {
  const { questionId, selectedOptionId } = req.body || {};

  if (!questionId || typeof questionId !== 'string') {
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

  const now = Date.now();
  const startTs = pending.startedAt || pending.createdAt;
  const elapsedSec = Math.max(0, Math.round((now - startTs) / 1000));
  const secondsSpent = Math.min(pending.maxTime, elapsedSec);
  const timeRemaining = Math.max(0, pending.maxTime - secondsSpent);

  // Allow 3s network latency grace period beyond the client countdown.
  // Always enforced against startedAt, falling back to createdAt if /daily/start was skipped.
  const timedOut = selectedOptionId == null || elapsedSec > pending.maxTime + 3;
  const isCorrect = !timedOut && Number(selectedOptionId) === Number(pending.correctId);

  try {
    const database = await db.getDB();
    const userId = req.user ? req.user.id : null;

    // ─── SINGLEPLAYER MODE ───────────────────────────────────────────────
    if (pending.mode === 'singleplayer') {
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
            mode: 'singleplayer',
            difficulty: pending.difficulty || 'normal',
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

          // Atomically update singleplayer highscore only when strictly beaten
          const userRow = await database.get("SELECT singleplayer_highscore FROM users WHERE id = ?", [userId]);
          const prevHigh = userRow ? (userRow.singleplayer_highscore || 0) : 0;
          if (streak > prevHigh) {
            await database.run("UPDATE users SET singleplayer_highscore = ? WHERE id = ?", [streak, userId]);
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
    if (pending.mode === 'puzzle') {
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
          const earnedXP = calculateServerXP({ mode: 'puzzle' });
          xpResult = await awardServerXP(database, userId, earnedXP);

          const userRow = await database.get("SELECT puzzle_best_streak FROM users WHERE id = ?", [userId]);
          const prevBest = userRow ? (userRow.puzzle_best_streak || 0) : 0;
          if (streak > prevBest) {
            await database.run("UPDATE users SET puzzle_best_streak = ? WHERE id = ?", [streak, userId]);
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
    if (pending.mode === 'daily') {
      const attemptResult = timedOut ? 'TIMEOUT' : (isCorrect ? 'CORRECT' : 'INCORRECT');
      let xpResult = null;
      let alreadyRecorded = false;

      if (userId && pending.date) {
        const today = new Date().toLocaleDateString('en-CA');
        const isTodayChallenge = pending.date === today;

        // Atomic unique-key insert guarantees XP can NEVER be earned twice for the same (user_id, date)
        const inserted = await database.get(
          `INSERT INTO user_daily_attempts (user_id, date, result, selected_option_id, seconds_spent)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (user_id, date) DO NOTHING
           RETURNING user_id`,
          [userId, pending.date, attemptResult, selectedOptionId != null ? Number(selectedOptionId) : null, secondsSpent]
        );

        if (inserted) {
          // Award XP ONLY for today's live challenge — archive puzzles can be played for calendar completion without XP farming
          if (attemptResult === 'CORRECT' && isTodayChallenge) {
            const earnedXP = calculateServerXP({
              mode: 'daily',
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

module.exports = router;
