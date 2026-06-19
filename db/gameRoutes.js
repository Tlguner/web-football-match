const express = require('express');
const router = express.Router();
const db = require('./db');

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
const MAX_RECENT_TEAMS = 14;

function recordRecentTeams(difficulty, id1, id2) {
  const arr = recentTeamIds[difficulty];
  arr.push(id1, id2);
  while (arr.length > MAX_RECENT_TEAMS) arr.shift();
}

// Core helper to generate a question directly from database queries
async function generateQuestionFromDB(difficulty) {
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
    'Real Madrid Club de Fútbol',
    'Futbol Club Barcelona',
    'Manchester United Football Club',
    'Manchester City Football Club',
    'Liverpool Football Club',
    'Chelsea Football Club',
    'Arsenal Football Club',
    'Tottenham Hotspur Football Club',
    'Bayern München',
    'Borussia Dortmund',
    'Juventus Football Club',
    'Associazione Calcio Milan',
    'Football Club Internazionale Milano S.p.A.',
    'Paris Saint-Germain Football Club',
    'Club Atlético de Madrid S.A.D.',
    'Sevilla Fútbol Club S.A.D.',
    'Bayer 04 Leverkusen Fußball',
    'Sport Lisboa e Benfica',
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

    // Step 2: Find a partner elite club with >= 2 common players (lower threshold since all are famous)
    const partner = await database.get(`
      SELECT pt2.team_id, COUNT(*) as common_count
      FROM player_teams pt1
      JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE pt1.team_id = ?
        AND t2.name IN (${eliteClubs.map(() => '?').join(',')})
      GROUP BY pt2.team_id
      HAVING common_count >= 2
      ORDER BY RANDOM()
      LIMIT 1
    `, [pivot.id, pivot.id, ...eliteClubs]);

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

    // [B-lite] Find a partner team with >= 2 common players
    const partner = await database.get(`
      SELECT pt2.team_id, COUNT(*) as common_count
      FROM player_teams pt1
      JOIN player_teams pt2 ON pt1.player_id = pt2.player_id AND pt2.team_id != ?
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE pt1.team_id = ?
        AND t2.league IN (${normalLeagues.map(() => '?').join(',')})
      GROUP BY pt2.team_id
      HAVING common_count >= 2
      ORDER BY RANDOM()
      LIMIT 1
    `, [pivot.id, pivot.id, ...normalLeagues]);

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
      HAVING team_count >= 2 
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
      ORDER BY RANDOM()
      LIMIT 3
    `, [team1Id, team2Id, team1Id, team2Id]);
  } else if (difficulty === 'normal') {
    distractors = await database.all(`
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
      ORDER BY RANDOM()
      LIMIT 3
    `, [team1Id, team2Id, team1Id, team2Id]);
  } else {
    distractors = await database.all(`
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
        SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value 
        FROM players p
        JOIN player_teams pt ON p.id = pt.player_id
        WHERE p.id NOT IN (${placeholders || "0"}) 
          AND p.market_value >= 25000000
        ORDER BY RANDOM() 
        LIMIT ?
      `, [...combinedExcluded, remainingNeeded]);
    } else if (difficulty === 'normal') {
      randomFallback = await database.all(`
        SELECT DISTINCT p.id, p.name, p.country, p.position, p.market_value 
        FROM players p
        JOIN player_teams pt ON p.id = pt.player_id
        WHERE p.id NOT IN (${placeholders || "0"}) 
          AND p.market_value >= 10000000 AND p.market_value < 40000000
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
  if (difficulty === 'easy' && eligibleCommon.length > 1) {
    const popularityRows = await database.all(`
      SELECT player_id, COUNT(team_id) as team_count
      FROM player_teams
      WHERE player_id IN (${eligibleCommon.map(() => "?").join(",")})
      GROUP BY player_id
      ORDER BY team_count DESC
    `, eligibleCommon.map(p => p.id));

    const topCount = Math.max(1, Math.ceil(popularityRows.length / 2));
    const popularIds = new Set(popularityRows.slice(0, topCount).map(r => r.player_id));
    const popularPlayers = eligibleCommon.filter(p => popularIds.has(p.id));
    correctAnswer = popularPlayers[Math.floor(Math.random() * popularPlayers.length)];
  } else {
    correctAnswer = eligibleCommon[Math.floor(Math.random() * eligibleCommon.length)];
  }

  const options = [correctAnswer, ...distractors].sort(() => 0.5 - Math.random());
  
  return {
    team1,
    team2,
    options: options.map(o => ({ id: o.id, name: o.name, country: o.country, position: o.position, market_value: o.market_value })),
    correctAnswer: { id: correctAnswer.id, name: correctAnswer.name },
    commonPlayerNames: commonPlayers.map(p => p.name.toLowerCase().trim()),
    commonPlayersDetails: commonPlayers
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
      replenishPool('easy');
      replenishPool('normal');
      replenishPool('hard');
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

    return res.json(question);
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

module.exports = router;
