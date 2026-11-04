const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const db = require('./db');
const { JWT_SECRET } = require('./authMiddleware');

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
 * Helper to strip raw answers and wrap question with a signed JWT token for safe client consumption
 */
function formatQuestionForClient(q) {
  if (!q) return null;
  const questionToken = jwt.sign(
    {
      correctId: q.correctAnswer ? q.correctAnswer.id : null,
      correctAnswer: q.correctAnswer || null,
      commonPlayersDetails: q.commonPlayersDetails || []
    },
    JWT_SECRET,
    { expiresIn: '10m' }
  );

  return {
    team1: q.team1,
    team2: q.team2,
    options: q.options,
    date: q.date,
    questionToken
  };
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
}, 3000);

/**
 * GET /api/game/singleplayer/question
 * Pops a pre-cached question from the pool and schedules async replenishment.
 */
router.get('/singleplayer/question', async (req, res) => {
  try {
    const difficulty = req.query.difficulty || 'hard';

    // Retrieve from pool
    let question = questionPools[difficulty].pop();

    // Trigger async replenishment in background if pool is running low
    if (questionPools[difficulty].length < POOL_TARGET_SIZE) {
      // Executed non-blocking in backend event loop
      replenishPool(difficulty);
    }

    // Fallback if pool is empty
    if (!question) {
      question = await generateQuestionFromDB(difficulty);
    }

    if (!question) {
      return res.status(500).json({ error: "Failed to generate singleplayer question." });
    }

    return res.json(formatQuestionForClient(question));
  } catch (err) {
    console.error("Error serving singleplayer question:", err);
    return res.status(500).json({ error: "Failed to generate question." });
  }
});

/**
 * POST /api/game/singleplayer/highscore
 * Updates the user's highscore in database if they are logged in,
 * otherwise processed as a guest (no DB updates needed).
 */
router.post('/singleplayer/highscore', async (req, res) => {
  const cookieHeader = req.headers.cookie;
  let token = null;

  if (cookieHeader) {
    const parsedCookie = cookieHeader
      .split(';')
      .map(c => c.trim())
      .find(c => c.startsWith('token='));
    if (parsedCookie) {
      token = parsedCookie.split('=')[1];
    }
  }

  const { score } = req.body;
  if (score === undefined || typeof score !== 'number') {
    return res.status(400).json({ error: "Score is required and must be a number." });
  }

  if (!token) {
    return res.json({ message: "Guest score processed.", newHighScore: false });
  }

  try {
    const { JWT_SECRET } = require('./authMiddleware');
    const jwt = require('jsonwebtoken');
    
    jwt.verify(token, JWT_SECRET, async (err, decodedUser) => {
      if (err) {
        return res.json({ message: "Guest score processed." });
      }

      const database = await db.getDB();
      const user = await database.get("SELECT singleplayer_highscore FROM users WHERE id = ?", [decodedUser.id]);
      
      if (user) {
        const currentHigh = user.singleplayer_highscore || 0;
        if (score > currentHigh) {
          await database.run("UPDATE users SET singleplayer_highscore = ? WHERE id = ?", [score, decodedUser.id]);
          console.log(`[Game] User ${decodedUser.username} updated Single Player high score to ${score}`);
          return res.json({ message: "New highscore saved!", newHighScore: true });
        }
      }
      return res.json({ message: "Score processed.", newHighScore: false });
    });
  } catch (err) {
    console.error("Error saving highscore:", err);
    return res.status(500).json({ error: "Failed to save highscore." });
  }
});

/**
 * POST /api/game/puzzle/best-streak
 * Updates the user's best puzzle streak in database if they are logged in.
 */
router.post('/puzzle/best-streak', async (req, res) => {
  const cookieHeader = req.headers.cookie;
  let token = null;

  if (cookieHeader) {
    const parsedCookie = cookieHeader
      .split(';')
      .map(c => c.trim())
      .find(c => c.startsWith('token='));
    if (parsedCookie) {
      token = parsedCookie.split('=')[1];
    }
  }

  const { streak } = req.body;
  if (streak === undefined || typeof streak !== 'number') {
    return res.status(400).json({ error: "Streak is required and must be a number." });
  }

  if (!token) {
    return res.json({ message: "Guest streak processed.", newRecord: false });
  }

  try {
    const { JWT_SECRET } = require('./authMiddleware');
    const jwt = require('jsonwebtoken');
    
    jwt.verify(token, JWT_SECRET, async (err, decodedUser) => {
      if (err) {
        return res.json({ message: "Guest streak processed." });
      }

      const database = await db.getDB();
      const user = await database.get("SELECT puzzle_best_streak FROM users WHERE id = ?", [decodedUser.id]);
      
      if (user) {
        const currentBest = user.puzzle_best_streak || 0;
        if (streak > currentBest) {
          await database.run("UPDATE users SET puzzle_best_streak = ? WHERE id = ?", [streak, decodedUser.id]);
          console.log(`[Game] User ${decodedUser.username} updated Puzzle Best Streak to ${streak}`);
          return res.json({ message: "New puzzle best streak saved!", newRecord: true });
        }
      }
      return res.json({ message: "Streak processed.", newRecord: false });
    });
  } catch (err) {
    console.error("Error saving puzzle best streak:", err);
    return res.status(500).json({ error: "Failed to save puzzle streak." });
  }
});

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
 * GET /api/game/daily
 * Returns the cached daily challenge for a specific date (or today), or generates a new one.
 */
router.get('/daily', async (req, res) => {
  try {
    const database = await db.getDB();
    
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

    // Check if we already generated a challenge for targetDate
    const challengeRow = await database.get('SELECT * FROM daily_challenges WHERE date = ?', [targetDate]);

    if (challengeRow) {
      const payload = JSON.parse(challengeRow.options_json);
      payload.date = targetDate;
      return res.json(formatQuestionForClient(payload));
    }

    // Otherwise, generate a new challenge for targetDate
    // Fetch player_id of the last 30 daily challenges to avoid duplicates
    const recentDailies = await database.all('SELECT player_id FROM daily_challenges ORDER BY date DESC LIMIT 30');
    const excludedPlayerIds = recentDailies.map(row => row.player_id).filter(id => id != null);

    // We generate a 'normal' difficulty question for the Daily Challenge, excluding recent ones
    const question = await generateQuestionFromDB('normal', excludedPlayerIds);
    if (!question) {
      return res.status(500).json({ error: "Failed to generate daily challenge." });
    }

    // Attach targetDate
    question.date = targetDate;

    // Save to the database (handle race conditions gracefully)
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
    } catch (insertErr) {
      const existing = await database.get('SELECT * FROM daily_challenges WHERE date = ?', [targetDate]);
      if (existing) {
        const payload = JSON.parse(existing.options_json);
        payload.date = targetDate;
        return res.json(formatQuestionForClient(payload));
      }
      throw insertErr;
    }

    return res.json(formatQuestionForClient(question));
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
 * Generates a career path puzzle question.
 */
router.get('/puzzle/question', async (req, res) => {
  try {
    const database = await db.getDB();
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

      const questionToken = jwt.sign(
        {
          correctId: correctAnswer.id,
          correctAnswer: { id: correctAnswer.id, name: correctAnswer.name, league: correctAnswer.league }
        },
        JWT_SECRET,
        { expiresIn: '10m' }
      );

      return res.json({
        playerName: randomPlayer.name,
        playerPosition: randomPlayer.position,
        playerCountry: randomPlayer.country,
        path: pathCopy,
        options: options,
        questionToken
      });
    }

    return res.status(500).json({ error: "Failed to generate puzzle question." });
  } catch (err) {
    console.error("Error serving puzzle question:", err);
    return res.status(500).json({ error: "Failed to generate puzzle question." });
  }
});

/**
 * POST /api/game/verify-answer
 * Statelessly verifies questionToken and returns whether choice was correct along with the verified answer.
 */
router.post('/verify-answer', (req, res) => {
  const { questionToken, selectedOptionId } = req.body;

  if (!questionToken) {
    return res.status(400).json({ error: "questionToken is required." });
  }

  jwt.verify(questionToken, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired question token." });
    }

    const isCorrect = selectedOptionId != null && Number(selectedOptionId) === Number(decoded.correctId);

    return res.json({
      isCorrect,
      correctAnswer: decoded.correctAnswer,
      commonPlayersDetails: decoded.commonPlayersDetails || []
    });
  });
});

module.exports = router;
