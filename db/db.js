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
      SELECT p.name, p.country, p.position 
      FROM players p
      JOIN player_teams pt1 ON p.id = pt1.player_id
      JOIN player_teams pt2 ON p.id = pt2.player_id
      JOIN teams t1 ON pt1.team_id = t1.id
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE LOWER(TRIM(t1.name)) = LOWER(TRIM(?)) 
        AND LOWER(TRIM(t2.name)) = LOWER(TRIM(?))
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
    const rows = await db.all("SELECT name FROM players ORDER BY name ASC");
    return rows.map(r => r.name);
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
    const rows = await db.all("SELECT name FROM teams ORDER BY name ASC");
    return rows.map(r => r.name);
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
