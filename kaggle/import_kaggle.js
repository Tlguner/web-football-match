/**
 * FootGuessr Clash - Zero-Dependency Kaggle Transfermarkt Data Importer
 * 
 * This script parses the Kaggle "Player Scores" CSV dataset (by davidcariboo)
 * line-by-line using high-speed, memory-efficient native Node streams.
 * It automatically filters out youth/junior teams (U17, U19, etc.) and implements
 * our Dynamic Premium League & Market Value filter to create a perfectly clean database.
 * 
 * Required Kaggle CSV files to place in the "kaggle/" folder:
 * 1. kaggle/clubs.csv
 * 2. kaggle/appearances.csv
 * 3. kaggle/players.csv
 * 
 * To run:
 * node kaggle/import_kaggle.js
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const sqlite3 = require('sqlite3').verbose();

// Paths
const DB_PATH = path.join(__dirname, '..', 'game.db');
const CLUBS_CSV = path.join(__dirname, 'clubs.csv');
const APPEARANCES_CSV = path.join(__dirname, 'appearances.csv');
const PLAYERS_CSV = path.join(__dirname, 'players.csv');

// Premium & Most Watched Leagues
const POPULAR_LEAGUES = new Set([
  'GB1',  // English Premier League
  'ES1',  // Spanish La Liga
  'IT1',  // Italian Serie A
  'L1',   // German Bundesliga
  'FR1',  // French Ligue 1
  'TR1',  // Turkish Süper Lig
  'NL1',  // Dutch Eredivisie
  'PO1',  // Portuguese Liga Portugal
  'SA1',  // Saudi Pro League
  'BRA1', // Brazilian Série A
  'MLS1'  // USA Major League Soccer
]);

const LEAGUE_NAME_MAP = {
  'GB1': 'English Premier League',
  'ES1': 'Spanish La Liga',
  'IT1': 'Italian Serie A',
  'L1': 'German Bundesliga',
  'FR1': 'French Ligue 1',
  'TR1': 'Turkish Süper Lig',
  'NL1': 'Dutch Eredivisie',
  'PO1': 'Portuguese Primeira Liga',
  'SA1': 'Saudi Pro League',
  'BRA1': 'Brazilian Série A',
  'MLS1': 'Major League Soccer (MLS)'
};

// Youth/junior keywords to exclude
const YOUTH_KEYWORDS = [
  'u19', 'u17', 'u18', 'u20', 'u21', 'u23', 'u22', 'u16', 'u15',
  'youth', 'yth.', 'reserves', 'b team', ' ii', ' iii', ' reserve',
  'sub-15', 'sub-17', 'sub-19', 'sub-20', 'under-', 'without club'
];

// Helper to clean and validate professional clubs
function isProfessionalClub(clubName) {
  if (!clubName) return false;
  const lower = clubName.toLowerCase();
  return !YOUTH_KEYWORDS.some(k => lower.includes(k));
}

// Helper to clean club name suffix (e.g. "Real Madrid CF" -> "Real Madrid")
function cleanClubName(name) {
  if (!name) return '';
  return name
    .replace(/\s+CF\s*$/i, '')
    .replace(/\s+FC\s*$/i, '')
    .replace(/\s+RC\s*$/i, '')
    .replace(/\s+AC\s*$/i, '')
    .replace(/\s+FK\s*$/i, '')
    .replace(/\s+SSC\s*$/i, '')
    .replace(/^\s*RC\s+/i, '')
    .replace(/^\s*FC\s+/i, '')
    .trim();
}

// Simple CSV line splitter (handles quotes correctly)
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

// Main Import Logic
async function main() {
  console.log("⚡ FootGuessr Kaggle Importer started with Dynamic Premium Filters...");
  
  // Verify files exist in kaggle/
  if (!fs.existsSync(CLUBS_CSV) || !fs.existsSync(PLAYERS_CSV) || !fs.existsSync(APPEARANCES_CSV)) {
    console.error("❌ ERROR: Missing required Kaggle CSV files inside the kaggle/ directory!");
    console.log("Please download 'clubs.csv', 'players.csv', and 'appearances.csv' from the David Cariboo Kaggle Player Scores dataset and place them in the 'kaggle/' folder.");
    process.exit(1);
  }

  const db = new sqlite3.Database(DB_PATH);
  console.log("Connected to SQLite database.");

  // Clean existing tables to prevent duplicate seed issues
  db.serialize(() => {
    db.run("DELETE FROM player_teams;");
    db.run("DELETE FROM players;");
    db.run("DELETE FROM teams;");
  });

  const professionalClubsMap = {}; // TM club_id -> { name: cleanedName, leagueId: string }
  const clubNameToSqlId = {};      // Cleaned club name -> SQLite auto-increment ID
  const playerCareersMap = {};     // TM player_id -> Set of TM club_ids

  // --- STEP 1: Parse clubs.csv ---
  console.log("⏳ Step 1/3: Parsing professional clubs...");
  let clubCount = 0;
  
  const clubsRl = readline.createInterface({
    input: fs.createReadStream(CLUBS_CSV),
    crlfDelay: Infinity
  });

  let clubHeaders = [];
  let isFirstClubLine = true;

  for await (const line of clubsRl) {
    if (isFirstClubLine) {
      clubHeaders = parseCSVLine(line);
      isFirstClubLine = false;
      continue;
    }

    const row = parseCSVLine(line);
    const clubId = row[clubHeaders.indexOf('club_id')];
    const rawName = row[clubHeaders.indexOf('name')];
    const domesticCompetitionId = row[clubHeaders.indexOf('domestic_competition_id')] || 'other';

    if (clubId && rawName && isProfessionalClub(rawName)) {
      const cleanedName = cleanClubName(rawName);
      professionalClubsMap[clubId] = {
        name: cleanedName,
        leagueId: domesticCompetitionId
      };
      clubCount++;
    }
  }

  // Bulk insert professional clubs into SQLite
  await new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION;");
      const stmt = db.prepare("INSERT OR IGNORE INTO teams (name, league) VALUES (?, ?);");
      
      let insertedCount = 0;
      Object.entries(professionalClubsMap).forEach(([id, clubData]) => {
        const realLeagueName = LEAGUE_NAME_MAP[clubData.leagueId] || 'Other Professional Leagues';
        stmt.run(clubData.name, realLeagueName, function(err) {
          if (!err && this.lastID) {
            clubNameToSqlId[clubData.name] = this.lastID;
            insertedCount++;
          }
        });
      });

      stmt.finalize();
      db.run("COMMIT;", (err) => {
        if (err) reject(err);
        else {
          console.log(`✅ Loaded ${clubCount} professional clubs into database.`);
          resolve();
        }
      });
    });
  });

  // --- STEP 2: Parse appearances.csv ---
  console.log("⏳ Step 2/3: Analyzing historical player careers (appearances.csv)...");
  
  const appearancesRl = readline.createInterface({
    input: fs.createReadStream(APPEARANCES_CSV),
    crlfDelay: Infinity
  });

  let appHeaders = [];
  let isFirstAppLine = true;
  let appCount = 0;

  for await (const line of appearancesRl) {
    if (isFirstAppLine) {
      appHeaders = parseCSVLine(line);
      isFirstAppLine = false;
      continue;
    }

    const row = parseCSVLine(line);
    const playerId = row[appHeaders.indexOf('player_id')];
    const clubId = row[appHeaders.indexOf('player_club_id')];

    // Only map if this is a professional club we recognized in Step 1
    if (playerId && clubId && professionalClubsMap[clubId]) {
      if (!playerCareersMap[playerId]) {
        playerCareersMap[playerId] = new Set();
      }
      playerCareersMap[playerId].add(clubId);
      appCount++;
    }
  }
  console.log(`✅ Analyzed ${appCount} career appearances.`);

  // --- STEP 3: Parse players.csv & Insert ---
  console.log("⏳ Step 3/3: Inserting clean professional player career profiles...");
  
  const playersRl = readline.createInterface({
    input: fs.createReadStream(PLAYERS_CSV),
    crlfDelay: Infinity
  });

  let pHeaders = [];
  let isFirstPLine = true;

  const playersToInsert = [];

  for await (const line of playersRl) {
    if (isFirstPLine) {
      pHeaders = parseCSVLine(line);
      isFirstPLine = false;
      continue;
    }

    const row = parseCSVLine(line);
    const playerId = row[pHeaders.indexOf('player_id')];
    const rawName = row[pHeaders.indexOf('name')];
    const country = row[pHeaders.indexOf('country_of_citizenship')] || 'Unknown';
    const rawPos = row[pHeaders.indexOf('sub_position')] || row[pHeaders.indexOf('position')] || 'Midfielder';
    const lastSeason = parseInt(row[pHeaders.indexOf('last_season')]) || 0;
    const marketValue = parseInt(row[pHeaders.indexOf('market_value_in_eur')]) || 0;

    // A. Dynamic Era Filter (lastSeason >= 2012 to capture classic era and current stars)
    if (playerId && rawName && lastSeason >= 2012) {
      const clubIds = playerCareersMap[playerId] || new Set();
      
      // Also add current club if missing
      const currentClubId = row[pHeaders.indexOf('current_club_id')];
      if (currentClubId && professionalClubsMap[currentClubId]) {
        clubIds.add(currentClubId);
      }

      if (clubIds.size > 0) {
        // B. Check if player has played in any of our POPULAR leagues
        let playedInPopularLeague = false;
        for (const cid of clubIds) {
          const clubInfo = professionalClubsMap[cid];
          if (clubInfo && POPULAR_LEAGUES.has(clubInfo.leagueId)) {
            playedInPopularLeague = true;
            break;
          }
        }

        // C. Apply Tiered Quality thresholds:
        // - In Popular Leagues: Need €300,000+ market value
        // - In Other Leagues: Need €1,500,000+ market value
        const requiredMarketValue = playedInPopularLeague ? 300000 : 1500000;

        if (marketValue >= requiredMarketValue) {
          playersToInsert.push({
            name: rawName,
            country,
            position: rawPos,
            clubIds: Array.from(clubIds)
          });
        }
      }
    }
  }

  // Bulk insert players and relationships into SQLite using synchronous loop over promises
  await new Promise((resolve, reject) => {
    db.run("BEGIN TRANSACTION;", async (err) => {
      if (err) return reject(err);
      
      try {
        const insertPlayer = db.prepare("INSERT OR IGNORE INTO players (name, country, position) VALUES (?, ?, ?);");
        const insertRelation = db.prepare("INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?);");
        
        let playersCount = 0;
        let relationCount = 0;

        for (const player of playersToInsert) {
          const sqlPlayerId = await new Promise((res, rej) => {
            insertPlayer.run(player.name, player.country, player.position, function(err) {
              if (err) rej(err);
              else res(this.lastID);
            });
          });

          if (sqlPlayerId) {
            playersCount++;
            for (const tmClubId of player.clubIds) {
              const clubData = professionalClubsMap[tmClubId];
              if (clubData) {
                const sqlClubId = clubNameToSqlId[clubData.name];
                if (sqlClubId) {
                  await new Promise((res, rej) => {
                    insertRelation.run(sqlPlayerId, sqlClubId, function(err) {
                      if (err) rej(err);
                      else res();
                    });
                  });
                  relationCount++;
                }
              }
            }
          }
        }

        insertPlayer.finalize();
        insertRelation.finalize();

        db.run("COMMIT;", (commitErr) => {
          if (commitErr) reject(commitErr);
          else {
            console.log(`✅ Success! Inserted ${playersCount} qualified professional players and ${relationCount} team relations.`);
            resolve();
          }
        });

      } catch (err) {
        db.run("ROLLBACK;", () => {
          reject(err);
        });
      }
    });
  });

  db.close();
  console.log("🎉 Database setup complete! Your FootGuessr arena is fully loaded and ready to play!");
}

main().catch(err => {
  console.error("❌ Fatal database import error:", err);
});
