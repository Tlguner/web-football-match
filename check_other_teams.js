const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const path = require('path');

async function main() {
  const dbPath = path.join(__dirname, 'game.db');
  const db = await open({ filename: dbPath, driver: sqlite3.Database });
  
  const rows = await db.all("SELECT id, name, display_name FROM teams WHERE league = 'Other' ORDER BY name LIMIT 100");
  console.log("Teams under 'Other' league:");
  console.log(rows);
}

main().catch(console.error);
