const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'game.db');
let dbConnection = null;

/**
 * Open or return the cached SQLite database connection.
 */
async function getDB() {
  if (!dbConnection) {
    dbConnection = await open({
      filename: DB_PATH,
      driver: sqlite3.Database
    });
    // Ensure foreign keys are enabled
    await dbConnection.run("PRAGMA foreign_keys = ON;");
    // Enable WAL (Write-Ahead Logging) mode for concurrent performance
    await dbConnection.run("PRAGMA journal_mode = WAL;");
    
    // Create users table if not exists
    await dbConnection.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        avatar_url TEXT DEFAULT 'default_avatar.svg',
        mmr INTEGER DEFAULT 1000,
        league TEXT DEFAULT 'Bronze V',
        wins INTEGER DEFAULT 0,
        losses INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Create analytics_events table if not exists
    await dbConnection.run(`
      CREATE TABLE IF NOT EXISTS analytics_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        user_id INTEGER,
        username TEXT,
        event_type TEXT NOT NULL,
        event_data TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await dbConnection.run(`
      CREATE INDEX IF NOT EXISTS idx_analytics_events_type ON analytics_events(event_type);
    `);
    await dbConnection.run(`
      CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at);
    `);

    // Create daily_challenges table if not exists
    await dbConnection.run(`
      CREATE TABLE IF NOT EXISTS daily_challenges (
        date TEXT PRIMARY KEY,
        team1_id INTEGER,
        team2_id INTEGER,
        player_id INTEGER,
        options_json TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (team1_id) REFERENCES teams(id),
        FOREIGN KEY (team2_id) REFERENCES teams(id),
        FOREIGN KEY (player_id) REFERENCES players(id)
      );
    `);

    // Create player_transfers table if not exists
    await dbConnection.run(`
      CREATE TABLE IF NOT EXISTS player_transfers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id INTEGER NOT NULL,
        from_team_name TEXT,
        to_team_name TEXT,
        transfer_date TEXT,
        season_name TEXT,
        FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
      );
    `);
    await dbConnection.run(`
      CREATE INDEX IF NOT EXISTS idx_player_transfers_player ON player_transfers(player_id);
    `);

    // Non-destructive schema migrations for Forgot Password & Google OAuth
    try {
      const tableInfo = await dbConnection.all("PRAGMA table_info(users);");
      const columnNames = tableInfo.map(c => c.name);
      
      if (!columnNames.includes("email")) {
        await dbConnection.run("ALTER TABLE users ADD COLUMN email TEXT;");
        console.log("[Migration] Added 'email' column to 'users' table.");
      }
      if (!columnNames.includes("reset_token")) {
        await dbConnection.run("ALTER TABLE users ADD COLUMN reset_token TEXT;");
        console.log("[Migration] Added 'reset_token' column to 'users' table.");
      }
      if (!columnNames.includes("reset_token_expires")) {
        await dbConnection.run("ALTER TABLE users ADD COLUMN reset_token_expires DATETIME;");
        console.log("[Migration] Added 'reset_token_expires' column to 'users' table.");
      }
      if (!columnNames.includes("singleplayer_highscore")) {
        await dbConnection.run("ALTER TABLE users ADD COLUMN singleplayer_highscore INTEGER DEFAULT 0;");
        console.log("[Migration] Added 'singleplayer_highscore' column to 'users' table.");
      }
      if (!columnNames.includes("otp_code")) {
        await dbConnection.run("ALTER TABLE users ADD COLUMN otp_code TEXT;");
        console.log("[Migration] Added 'otp_code' column to 'users' table.");
      }
      if (!columnNames.includes("otp_expires")) {
        await dbConnection.run("ALTER TABLE users ADD COLUMN otp_expires DATETIME;");
        console.log("[Migration] Added 'otp_expires' column to 'users' table.");
      }
      if (!columnNames.includes("is_verified")) {
        await dbConnection.run("ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0;");
        // For backwards compatibility, set existing users to verified
        await dbConnection.run("UPDATE users SET is_verified = 1 WHERE is_verified IS NULL OR is_verified = 0;");
        console.log("[Migration] Added 'is_verified' column to 'users' table and migrated existing accounts.");
      }
      if (!columnNames.includes("is_admin")) {
        await dbConnection.run("ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0;");
        console.log("[Migration] Added 'is_admin' column to 'users' table.");
      }

      // Automatically migrate team leagues to precise categories
      const sampleTeam = await dbConnection.get("SELECT league FROM teams LIMIT 1;");
      if (sampleTeam && sampleTeam.league === "Professional Football League") {
        console.log("[Migration] Converting team leagues to professional specific categories...");
        const teams = await dbConnection.all("SELECT id, name FROM teams;");
        await dbConnection.run("BEGIN TRANSACTION;");
        try {
          for (const t of teams) {
            let league = "Other";
            const tn = t.name.toLowerCase();
            
            if (["manchester united", "manchester city", "chelsea", "liverpool", "arsenal", "tottenham hotspur", "aston villa", "west ham united", "everton", "leicester city", "newcastle united", "fulham", "brentford", "brighton & hove albion", "southampton", "stroke city", "sunderland", "hull city", "crystal palace"].some(kw => tn.includes(kw))) {
              league = "English Premier League";
            } else if (["real madrid", "barcelona", "atletico madrid", "sevilla", "real sociedad", "valencia", "villareal", "girona", "real betis", "athletic bilbao", "malaga", "zaragoza", "osasuna", "deportivo la coruna", "rayo vallecano"].some(kw => tn.includes(kw))) {
              league = "Spanish La Liga";
            } else if (["juventus", "ac milan", "inter milan", "roma", "napoli", "lazio", "fiorentina", "atalanta", "palermo", "udinese", "verona", "sampdoria", "bologna", "genoa", "como"].some(kw => tn.includes(kw))) {
              league = "Italian Serie A";
            } else if (["bayern munich", "borussia dortmund", "bayer leverkusen", "rb leipzig", "schalke 04", "werder bremen", "wolfsburg", "borussia monchengladbach", "hoffenheim", "vfb stuttgart", "vfl bochum"].some(kw => tn.includes(kw))) {
              league = "German Bundesliga";
            } else if (["paris saint-germain", "monaco", "lille", "lyon", "marseille", "rennes", "saint-etienne", "bordeaux", "metz", "grenoble", "tours", "istres"].some(kw => tn.includes(kw))) {
              league = "French Ligue 1";
            } else if (["al nassr", "al hilal", "al ittihad", "al ahli", "al ettifaq", "al shabab", "al jazira", "al qadsiah"].some(kw => tn.includes(kw))) {
              league = "Saudi Pro League";
            } else if (["inter miami", "la galaxy", "orlando city", "los angeles fc", "toronto fc", "chicago fire", "new york city fc", "new york red bulls", "houston dynamo", "d.c. united", "vancouver whitecaps"].some(kw => tn.includes(kw))) {
              league = "Major League Soccer (MLS)";
            } else if (["ajax", "psv eindhoven", "feyenoord", "willem ii", "groningen", "heerenveen", "vitesse", "twente"].some(kw => tn.includes(kw))) {
              league = "Dutch Eredivisie";
            } else if (["benfica", "porto", "sporting cp", "rio ave", "braga", "gil vicente"].some(kw => tn.includes(kw))) {
              league = "Portuguese Primeira Liga";
            } else if (["galatasaray", "fenerbahce", "besiktas", "trabzonspor", "bursaspor", "adanaspor", "basaksehir", "antalyaspor", "konyaspor", "sivasspor", "alanyaspor", "ankaragucu", "genclerbirligi", "goztepe", "rize"].some(kw => tn.includes(kw))) {
              league = "Turkish Süper Lig";
            }
            
            await dbConnection.run("UPDATE teams SET league = ? WHERE id = ?;", [league, t.id]);
          }
          await dbConnection.run("COMMIT;");
          console.log("[Migration] Team leagues updated successfully!");
        } catch (err) {
          await dbConnection.run("ROLLBACK;");
          throw err;
        }
      }
    } catch (err) {
      console.error("[Migration] Error running users table schema migrations:", err);
    }
  }
  return dbConnection;
}

/**
 * Find all players who have played for both teamA and teamB.
 * @param {string} teamA
 * @param {string} teamB
 * @returns {Promise<Array<{name: string, country: string, position: string}>>}
 */
async function getMatchingPlayers(teamA, teamB) {
  try {
    const db = await getDB();
    const query = `
      SELECT p.name, p.country, p.position, p.market_value 
      FROM players p
      JOIN player_teams pt1 ON p.id = pt1.player_id
      JOIN player_teams pt2 ON p.id = pt2.player_id
      JOIN teams t1 ON pt1.team_id = t1.id
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE LOWER(TRIM(COALESCE(t1.display_name, t1.name))) = LOWER(TRIM(?)) 
        AND LOWER(TRIM(COALESCE(t2.display_name, t2.name))) = LOWER(TRIM(?))
    `;
    return await db.all(query, [teamA, teamB]);
  } catch (err) {
    console.error(`Error querying matching players for "${teamA}" and "${teamB}":`, err);
    return [];
  }
}

/**
 * Get a list of all player names for autocomplete and suggestions.
 * @returns {Promise<string[]>}
 */
async function getAllPlayerNames() {
  try {
    const db = await getDB();
    const rows = await db.all("SELECT name, market_value FROM players ORDER BY market_value DESC, name ASC");
    return rows.map(r => ({ name: r.name, market_value: r.market_value || 0 }));
  } catch (err) {
    console.error("Error fetching all player names:", err);
    return [];
  }
}

/**
 * Get a list of all team names for autocomplete and suggestions.
 * @returns {Promise<string[]>}
 */
async function getAllTeamNames() {
  try {
    const db = await getDB();
    const rows = await db.all("SELECT DISTINCT COALESCE(display_name, name) as team_name, league FROM teams ORDER BY team_name ASC");
    return rows.map(r => ({ name: r.team_name, league: r.league }));
  } catch (err) {
    console.error("Error fetching all team names:", err);
    return [];
  }
}

module.exports = {
  getDB,
  getMatchingPlayers,
  getAllPlayerNames,
  getAllTeamNames
};
