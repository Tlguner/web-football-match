const { Pool } = require('pg');
const { DEFAULT_SPORT, getSport, getSafeScoreColumn } = require('./sports');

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
    const disableSsl =
      process.env.NODE_ENV !== 'production' &&
      String(process.env.DATABASE_SSL || '').toLowerCase() === 'disable';

    poolConnection = new Pool({
      connectionString,
      ...(disableSsl ? {} : { ssl: { rejectUnauthorized: false } })
    });
  }
  return poolConnection;
}

/**
 * Cleanly closes and resets the connection pool (useful for graceful shutdown and tests).
 */
async function closePool() {
  if (poolConnection) {
    const p = poolConnection;
    poolConnection = null;
    await p.end();
  }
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
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find a single team by exact normalized name or display_name within a sport.
 */
async function findExactTeam(teamName, sport = DEFAULT_SPORT) {
  if (typeof teamName !== 'string' || !teamName.trim()) return null;
  const db = await getDB();
  const clean = cleanTeamSearchParam(teamName);
  if (!clean) return null;
  return await db.get(
    `SELECT id, COALESCE(display_name, name) AS name, league
     FROM teams
     WHERE sport = ?
       AND (
         unaccent(lower(trim(name))) = ? OR
         unaccent(lower(trim(COALESCE(display_name, '')))) = ?
       )
     LIMIT 1`,
    [sport, clean, clean]
  );
}

/**
 * Default sport stats when a user has no row yet in user_sport_stats.
 */
const DEFAULT_SPORT_STATS = Object.freeze({
  mmr: 1000,
  league: 'Bronze V',
  wins: 0,
  losses: 0,
  singleplayer_highscore: 0,
  puzzle_best_streak: 0,
});

/**
 * Fetch per-sport stats for a user from user_sport_stats (falls back to defaults if absent).
 */
async function getUserSportStats(database, userId, sport = DEFAULT_SPORT) {
  if (!userId) return { ...DEFAULT_SPORT_STATS };
  const row = await database.get(
    `SELECT mmr, league, wins, losses, singleplayer_highscore, puzzle_best_streak
     FROM user_sport_stats
     WHERE user_id = ? AND sport = ?`,
    [userId, sport]
  );
  if (!row) {
    return { ...DEFAULT_SPORT_STATS };
  }
  return {
    mmr: row.mmr ?? 1000,
    league: row.league || 'Bronze V',
    wins: row.wins || 0,
    losses: row.losses || 0,
    singleplayer_highscore: row.singleplayer_highscore || 0,
    puzzle_best_streak: row.puzzle_best_streak || 0,
  };
}

/**
 * Find all players who have played for both teamA and teamB in the given sport.
 * Supports sport.teamMatch === 'exact' or 'contains'.
 * @param {string} teamA
 * @param {string} teamB
 * @param {string} [sport='football']
 */
async function getMatchingPlayers(teamA, teamB, sport = DEFAULT_SPORT) {
  try {
    const db = await getDB();
    const sportCfg = getSport(sport);
    const cleanA = cleanTeamSearchParam(teamA);
    const cleanB = cleanTeamSearchParam(teamB);

    if (sportCfg.teamMatch === 'exact') {
      const query = `
        SELECT DISTINCT
          p.id,
          p.name,
          p.country,
          p.position,
          p.market_value,
          p.popularity_score,
          (SELECT COUNT(DISTINCT ptc.team_id) FROM player_teams ptc WHERE ptc.player_id = p.id)::int AS team_count
        FROM players p
        JOIN player_teams pt1 ON p.id = pt1.player_id
        JOIN player_teams pt2 ON p.id = pt2.player_id
        JOIN teams t1 ON pt1.team_id = t1.id
        JOIN teams t2 ON pt2.team_id = t2.id
        WHERE p.sport = ?
          AND t1.sport = ?
          AND t2.sport = ?
          AND (
            unaccent(lower(trim(t1.name))) = ? OR
            unaccent(lower(trim(COALESCE(t1.display_name, '')))) = ?
          ) AND (
            unaccent(lower(trim(t2.name))) = ? OR
            unaccent(lower(trim(COALESCE(t2.display_name, '')))) = ?
          )
      `;
      return await db.all(query, [sport, sport, sport, cleanA, cleanA, cleanB, cleanB]);
    }

    // Default ('contains'): accent-insensitive substring search scoped strictly to sport
    const query = `
      SELECT DISTINCT
        p.id,
        p.name,
        p.country,
        p.position,
        p.market_value,
        p.popularity_score,
        (SELECT COUNT(DISTINCT ptc.team_id) FROM player_teams ptc WHERE ptc.player_id = p.id)::int AS team_count
      FROM players p
      JOIN player_teams pt1 ON p.id = pt1.player_id
      JOIN player_teams pt2 ON p.id = pt2.player_id
      JOIN teams t1 ON pt1.team_id = t1.id
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE p.sport = ?
        AND t1.sport = ?
        AND t2.sport = ?
        AND (
          unaccent(lower(t1.name)) LIKE '%' || ? || '%' OR
          unaccent(lower(COALESCE(t1.display_name, ''))) LIKE '%' || ? || '%'
        ) AND (
          unaccent(lower(t2.name)) LIKE '%' || ? || '%' OR
          unaccent(lower(COALESCE(t2.display_name, ''))) LIKE '%' || ? || '%'
        )
    `;
    return await db.all(query, [sport, sport, sport, cleanA, cleanA, cleanB, cleanB]);
  } catch (err) {
    console.error(`Error querying matching players for "${teamA}" and "${teamB}" (${sport}):`, err);
    return [];
  }
}

/**
 * Get a list of all player names for autocomplete and suggestions in a specific sport.
 */
async function getAllPlayerNames(sport = DEFAULT_SPORT) {
  try {
    const db = await getDB();
    const scoreCol = getSafeScoreColumn(sport);
    const rows = await db.all(
      `SELECT name, market_value, popularity_score
       FROM players
       WHERE sport = ?
       ORDER BY COALESCE(${scoreCol}, 0) DESC, name ASC`,
      [sport]
    );
    return rows.map((r) => ({
      name: r.name,
      market_value: r.market_value ? Number(r.market_value) : 0,
      ...(r.popularity_score != null ? { popularity_score: Number(r.popularity_score) } : {}),
    }));
  } catch (err) {
    console.error(`Error fetching all player names (${sport}):`, err);
    return [];
  }
}

/**
 * Get a list of all team names for autocomplete and suggestions in a specific sport.
 */
async function getAllTeamNames(sport = DEFAULT_SPORT) {
  try {
    const db = await getDB();
    const rows = await db.all(
      `SELECT DISTINCT COALESCE(display_name, name) as team_name, league
       FROM teams
       WHERE sport = ?
       ORDER BY team_name ASC`,
      [sport]
    );
    return rows.map((r) => ({ name: r.team_name, league: r.league }));
  } catch (err) {
    console.error(`Error fetching all team names (${sport}):`, err);
    return [];
  }
}

/**
 * Ensure runtime security/sync/multi-sport tables & migrations exist in PostgreSQL (idempotent).
 * Runs inside a single dedicated client connection with advisory lock so concurrent boots never collide.
 */
async function initRuntimeTables() {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query(`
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
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_user_daily_attempts_user ON user_daily_attempts(user_id);
    `);
    await client.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_sub VARCHAR(255) UNIQUE;
    `);

    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(727001)');

    await client.query(`ALTER TABLE teams               ADD COLUMN IF NOT EXISTS sport VARCHAR(20) NOT NULL DEFAULT 'football'`);
    await client.query(`ALTER TABLE teams               ADD COLUMN IF NOT EXISTS external_id VARCHAR(50)`);
    await client.query(`ALTER TABLE players             ADD COLUMN IF NOT EXISTS sport VARCHAR(20) NOT NULL DEFAULT 'football'`);
    await client.query(`ALTER TABLE players             ADD COLUMN IF NOT EXISTS external_id VARCHAR(50)`);
    await client.query(`ALTER TABLE players             ADD COLUMN IF NOT EXISTS popularity_score INTEGER`);
    await client.query(`ALTER TABLE daily_challenges    ADD COLUMN IF NOT EXISTS sport VARCHAR(20) NOT NULL DEFAULT 'football'`);
    await client.query(`ALTER TABLE user_daily_attempts ADD COLUMN IF NOT EXISTS sport VARCHAR(20) NOT NULL DEFAULT 'football'`);

    await client.query(`ALTER TABLE players DROP CONSTRAINT IF EXISTS players_name_key`);
    await client.query(`ALTER TABLE teams   DROP CONSTRAINT IF EXISTS teams_name_key`);

    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_players_sport_name ON players(sport, name)`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_teams_sport_name   ON teams(sport, name)`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_players_sport_ext  ON players(sport, external_id) WHERE external_id IS NOT NULL`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_teams_sport_ext    ON teams(sport, external_id)   WHERE external_id IS NOT NULL`);

    await client.query(`
      DO $$
      DECLARE pk TEXT; n INT;
      BEGIN
        SELECT conname, cardinality(conkey) INTO pk, n FROM pg_constraint
         WHERE conrelid = 'daily_challenges'::regclass AND contype = 'p';
        IF n = 1 THEN
          EXECUTE format('ALTER TABLE daily_challenges DROP CONSTRAINT %I, ADD PRIMARY KEY (sport, date)', pk);
        END IF;
        SELECT conname, cardinality(conkey) INTO pk, n FROM pg_constraint
         WHERE conrelid = 'user_daily_attempts'::regclass AND contype = 'p';
        IF n = 2 THEN
          EXECUTE format('ALTER TABLE user_daily_attempts DROP CONSTRAINT %I, ADD PRIMARY KEY (user_id, sport, date)', pk);
        END IF;
      END $$;
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS user_sport_stats (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sport VARCHAR(20) NOT NULL,
        mmr INTEGER NOT NULL DEFAULT 1000,
        league VARCHAR(100) NOT NULL DEFAULT 'Bronze V',
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        singleplayer_highscore INTEGER NOT NULL DEFAULT 0,
        puzzle_best_streak INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, sport)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_uss_sport_mmr ON user_sport_stats(sport, mmr DESC)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_uss_sport_highscore ON user_sport_stats(sport, singleplayer_highscore DESC)`);

    await client.query(`
      INSERT INTO user_sport_stats (user_id, sport, mmr, league, wins, losses, singleplayer_highscore, puzzle_best_streak)
      SELECT id, 'football', COALESCE(mmr,1000), COALESCE(league,'Bronze V'), COALESCE(wins,0), COALESCE(losses,0),
             COALESCE(singleplayer_highscore,0), COALESCE(puzzle_best_streak,0)
      FROM users ON CONFLICT (user_id, sport) DO NOTHING
    `);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  getDB,
  getPool,
  closePool,
  initRuntimeTables,
  cleanTeamSearchParam,
  findExactTeam,
  DEFAULT_SPORT_STATS,
  getUserSportStats,
  getMatchingPlayers,
  getAllPlayerNames,
  getAllTeamNames
};
