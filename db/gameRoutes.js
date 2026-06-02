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

  if (difficulty === 'easy') {
    // Find a random player who has played for at least 2 teams in the top 5 leagues
    const easyPlayerRow = await database.get(`
      SELECT pt1.player_id
      FROM player_teams pt1
      JOIN teams t1 ON pt1.team_id = t1.id
      JOIN player_teams pt2 ON pt1.player_id = pt2.player_id
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE pt1.team_id != pt2.team_id
        AND t1.league IN (${easyLeagues.map(() => "?").join(",")})
        AND t2.league IN (${easyLeagues.map(() => "?").join(",")})
      ORDER BY RANDOM()
      LIMIT 1
    `, [...easyLeagues, ...easyLeagues]);

    if (!easyPlayerRow) return null;
    playerId = easyPlayerRow.player_id;

    // Get all teams they played for in the top 5 leagues
    const teams = await database.all(`
      SELECT pt.team_id 
      FROM player_teams pt
      JOIN teams t ON pt.team_id = t.id
      WHERE pt.player_id = ?
        AND t.league IN (${easyLeagues.map(() => "?").join(",")})
    `, [playerId, ...easyLeagues]);

    const shuffled = teams.sort(() => 0.5 - Math.random());
    team1Id = shuffled[0].team_id;
    team2Id = shuffled[1].team_id;

  } else if (difficulty === 'normal') {
    // Find a random player who has played for at least 2 teams in the top 10 leagues
    const normalPlayerRow = await database.get(`
      SELECT pt1.player_id
      FROM player_teams pt1
      JOIN teams t1 ON pt1.team_id = t1.id
      JOIN player_teams pt2 ON pt1.player_id = pt2.player_id
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE pt1.team_id != pt2.team_id
        AND t1.league IN (${normalLeagues.map(() => "?").join(",")})
        AND t2.league IN (${normalLeagues.map(() => "?").join(",")})
      ORDER BY RANDOM()
      LIMIT 1
    `, [...normalLeagues, ...normalLeagues]);

    if (!normalPlayerRow) return null;
    playerId = normalPlayerRow.player_id;

    // Get all teams they played for in the top 10 leagues
    const teams = await database.all(`
      SELECT pt.team_id 
      FROM player_teams pt
      JOIN teams t ON pt.team_id = t.id
      WHERE pt.player_id = ?
        AND t.league IN (${normalLeagues.map(() => "?").join(",")})
    `, [playerId, ...normalLeagues]);

    const shuffled = teams.sort(() => 0.5 - Math.random());
    team1Id = shuffled[0].team_id;
    team2Id = shuffled[1].team_id;

  } else {
    // Hard mode (unrestricted random)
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
  const team1 = await database.get("SELECT id, name, league FROM teams WHERE id = ?", [team1Id]);
  const team2 = await database.get("SELECT id, name, league FROM teams WHERE id = ?", [team2Id]);
  
  if (!team1 || !team2) return null;
  
  // Fetch all common players who played for both teams
  const commonPlayers = await database.all(`
    SELECT p.id, p.name, p.country, p.position 
    FROM players p
    JOIN player_teams pt1 ON p.id = pt1.player_id
    JOIN player_teams pt2 ON p.id = pt2.player_id
    WHERE pt1.team_id = ? AND pt2.team_id = ?
  `, [team1Id, team2Id]);
  
  // Fetch realistic distractors (played for team1 or team2, but not both)
  let distractors = await database.all(`
    SELECT DISTINCT p.id, p.name, p.country, p.position
    FROM players p
    JOIN player_teams pt ON p.id = pt.player_id
    WHERE (pt.team_id = ? OR pt.team_id = ?)
      AND p.id NOT IN (
        SELECT player_id FROM player_teams WHERE team_id = ?
        INTERSECT
        SELECT player_id FROM player_teams WHERE team_id = ?
      )
    ORDER BY RANDOM()
    LIMIT 3
  `, [team1Id, team2Id, team1Id, team2Id]);
  
  // If we don't have enough distractors, grab some completely random players matching difficulty restrictions
  if (distractors.length < 3) {
    const remainingNeeded = 3 - distractors.length;
    const commonPlayerIds = commonPlayers.map(p => p.id);
    const distractorIds = distractors.map(p => p.id);
    
    const combinedExcluded = commonPlayerIds.concat(distractorIds);
    const placeholders = combinedExcluded.map(() => "?").join(",");
    
    let randomFallback;
    if (difficulty === 'easy') {
      randomFallback = await database.all(`
        SELECT DISTINCT p.id, p.name, p.country, p.position 
        FROM players p
        JOIN player_teams pt ON p.id = pt.player_id
        JOIN teams t ON pt.team_id = t.id
        WHERE p.id NOT IN (${placeholders || "0"}) 
          AND t.league IN (${easyLeagues.map(() => "?").join(",")})
        ORDER BY RANDOM() 
        LIMIT ?
      `, [...combinedExcluded, ...easyLeagues, remainingNeeded]);
    } else if (difficulty === 'normal') {
      randomFallback = await database.all(`
        SELECT DISTINCT p.id, p.name, p.country, p.position 
        FROM players p
        JOIN player_teams pt ON p.id = pt.player_id
        JOIN teams t ON pt.team_id = t.id
        WHERE p.id NOT IN (${placeholders || "0"}) 
          AND t.league IN (${normalLeagues.map(() => "?").join(",")})
        ORDER BY RANDOM() 
        LIMIT ?
      `, [...combinedExcluded, ...normalLeagues, remainingNeeded]);
    } else {
      randomFallback = await database.all(`
        SELECT id, name, country, position 
        FROM players 
        WHERE id NOT IN (${placeholders || "0"}) 
        ORDER BY RANDOM() 
        LIMIT ?
      `, [...combinedExcluded, remainingNeeded]);
    }
    
    distractors = distractors.concat(randomFallback);
  }
  
  // Form options (1 correct answer + 3 distractors)
  const correctAnswer = commonPlayers[Math.floor(Math.random() * commonPlayers.length)];
  const options = [correctAnswer, ...distractors].sort(() => 0.5 - Math.random());
  
  return {
    team1,
    team2,
    options: options.map(o => ({ id: o.id, name: o.name, country: o.country, position: o.position })),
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
