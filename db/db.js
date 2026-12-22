const { Pool } = require('pg');

let poolConnection = null;

/**
 * Get or initialize the PostgreSQL connection pool.
 */
function getPool() {
  if (!poolConnection) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("❌ DATABASE_URL environment variable is missing from .env!");
    }
    poolConnection = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false }
    });
  }
  return poolConnection;
}

/**
 * Dynamically converts SQLite style ? placeholders to PostgreSQL $1, $2 style placeholders.
 * E.g., "SELECT * FROM users WHERE id = ? AND name = ?" => "SELECT * FROM users WHERE id = $1 AND name = $2"
 */
function convertSqlPlaceholders(sql) {
  let index = 1;
  return sql.replace(/\?/g, () => `$${index++}`);
}

/**
 * Compatibility wrapper to simulate SQLite's db object methods on top of pg.Pool
 */
async function getDB() {
  const pool = getPool();
  return {
    get: async (sql, params = []) => {
      const pgSql = convertSqlPlaceholders(sql);
      const res = await pool.query(pgSql, params);
      return res.rows[0]; // SQLite db.get returns undefined if no rows match
    },
    all: async (sql, params = []) => {
      const pgSql = convertSqlPlaceholders(sql);
      const res = await pool.query(pgSql, params);
      return res.rows; // SQLite db.all returns empty array if no rows match
    },
    run: async (sql, params = []) => {
      const pgSql = convertSqlPlaceholders(sql);
      const res = await pool.query(pgSql, params);
      return {
        changes: res.rowCount,
        lastID: res.rows && res.rows[0] ? res.rows[0].id : null
      };
    }
  };
}

/**
 * Clean Turkish / special characters for team matching parameters.
 */
function cleanTeamSearchParam(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find all players who have played for both teamA and teamB using PostgreSQL unaccent.
 * @param {string} teamA
 * @param {string} teamB
 * @returns {Promise<Array<{name: string, country: string, position: string, market_value: number}>>}
 */
async function getMatchingPlayers(teamA, teamB) {
  try {
    const db = await getDB();
    const cleanA = cleanTeamSearchParam(teamA);
    const cleanB = cleanTeamSearchParam(teamB);

    // Using unaccent() for accent-insensitive searches in PostgreSQL
    const query = `
      SELECT DISTINCT p.name, p.country, p.position, p.market_value 
      FROM players p
      JOIN player_teams pt1 ON p.id = pt1.player_id
      JOIN player_teams pt2 ON p.id = pt2.player_id
      JOIN teams t1 ON pt1.team_id = t1.id
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE (
        unaccent(lower(t1.name)) LIKE '%' || ? || '%' OR
        unaccent(lower(t1.display_name)) LIKE '%' || ? || '%'
      ) AND (
        unaccent(lower(t2.name)) LIKE '%' || ? || '%' OR
        unaccent(lower(t2.display_name)) LIKE '%' || ? || '%'
      )
    `;
    return await db.all(query, [cleanA, cleanA, cleanB, cleanB]);
  } catch (err) {
    console.error(`Error querying matching players for "${teamA}" and "${teamB}":`, err);
    return [];
  }
}

/**
 * Get a list of all player names for autocomplete and suggestions.
 * @returns {Promise<Array<{name: string, market_value: number}>>}
 */
async function getAllPlayerNames() {
  try {
    const db = await getDB();
    const rows = await db.all("SELECT name, market_value FROM players ORDER BY market_value DESC, name ASC");
    return rows.map(r => ({ name: r.name, market_value: r.market_value ? Number(r.market_value) : 0 }));
  } catch (err) {
    console.error("Error fetching all player names:", err);
    return [];
  }
}

/**
 * Get a list of all team names for autocomplete and suggestions.
 * @returns {Promise<Array<{name: string, league: string}>>}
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

/**
 * Ensure runtime security/sync tables exist in PostgreSQL (idempotent).
 */
async function initRuntimeTables() {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_daily_attempts (
      user_id INTEGER NOT NULL,
      date VARCHAR(20) NOT NULL,
      result VARCHAR(20) NOT NULL,
      selected_option_id INTEGER,
      seconds_spent INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, date),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_user_daily_attempts_user ON user_daily_attempts(user_id);
  `);
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_sub VARCHAR(255) UNIQUE;
  `);
}

module.exports = {
  getDB,
  getPool,
  initRuntimeTables,
  getMatchingPlayers,
  getAllPlayerNames,
  getAllTeamNames
};
