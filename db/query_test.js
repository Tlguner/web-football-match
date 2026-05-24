/**
 * FootGuessr - Quick SQLite Database Query Tester
 * 
 * Usage:
 * 1. Get random sample players:
 *    node db/query_test.js
 * 
 * 2. Search for a specific player by name:
 *    node db/query_test.js "Miroslav Klose"
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'game.db');
const db = new sqlite3.Database(DB_PATH);

const searchQuery = process.argv.slice(2).join(" ");

if (searchQuery) {
  console.log(`🔎 Searching for player: "${searchQuery}"...\n`);
  
  // Find player and their career teams
  const query = `
    SELECT p.id AS player_id, p.name AS player_name, p.country, p.position, t.name AS team_name
    FROM players p
    JOIN player_teams pt ON p.id = pt.player_id
    JOIN teams t ON pt.team_id = t.id
    WHERE p.name LIKE ?
  `;

  db.all(query, [`%${searchQuery}%`], (err, rows) => {
    if (err) {
      console.error("❌ SQL Query Error:", err);
      db.close();
      return;
    }

    if (rows.length === 0) {
      console.log(`❌ No players found matching: "${searchQuery}"`);
    } else {
      // Group by player
      const players = {};
      rows.forEach(row => {
        if (!players[row.player_id]) {
          players[row.player_id] = {
            id: row.player_id,
            name: row.player_name,
            country: row.country,
            position: row.position,
            teams: []
          };
        }
        players[row.player_id].teams.push(row.team_name);
      });

      console.log(`✨ Found ${Object.keys(players).length} matching profiles:\n`);
      Object.values(players).forEach(p => {
        console.log(`👤 [ID: ${p.id}] ${p.name} (${p.country} - ${p.position})`);
        console.log(`   🏟️  Career Teams: ${p.teams.join(" ➔ ")}`);
        console.log(`   --------------------------------------------------`);
      });
    }
    db.close();
  });

} else {
  console.log(`⚡ FootGuessr Database Quick Overview (Random 5 Players):\n`);
  
  // Get random 5 players and their teams
  const query = `
    SELECT p.id AS player_id, p.name AS player_name, p.country, p.position, t.name AS team_name
    FROM players p
    JOIN player_teams pt ON p.id = pt.player_id
    JOIN teams t ON pt.team_id = t.id
    WHERE p.id IN (SELECT id FROM players ORDER BY RANDOM() LIMIT 5)
  `;

  db.all(query, [], (err, rows) => {
    if (err) {
      console.error("❌ SQL Query Error:", err);
      db.close();
      return;
    }

    const players = {};
    rows.forEach(row => {
      if (!players[row.player_id]) {
        players[row.player_id] = {
          id: row.player_id,
          name: row.player_name,
          country: row.country,
          position: row.position,
          teams: []
        };
      }
      players[row.player_id].teams.push(row.team_name);
    });

    Object.values(players).forEach(p => {
      console.log(`👤 [ID: ${p.id}] ${p.name} (${p.country} - ${p.position})`);
      console.log(`   🏟️  Career Teams: ${p.teams.join(" ➔ ")}`);
      console.log(`   --------------------------------------------------`);
    });
    
    console.log(`\n💡 Tip: You can search any player by running: node db/query_test.js "Player Name"`);
    db.close();
  });
}
