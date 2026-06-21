/**
 * FootGuessr Clash - Historical Transfer Importer (1992-2023)
 * 
 * Streams Kaggle's "Football Player Transfers (1992-2023)" dataset,
 * maps players, clubs, and establishes career relationships (junctions)
 * directly into the SQLite game database.
 * 
 * To resolve nationalities and peak market values for older players:
 * 1. Checks if player exists in SQLite db
 * 2. Matches against players in `kaggle/players.csv` (by name)
 * 3. Uses a curated legends lookup for classic players (90s/00s)
 * 4. Falls back to the league country or skips low-fee unknown players to keep quality high.
 * 
 * Run: node kaggle/import_historical_transfers.js
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const sqlite3 = require('sqlite3').verbose();

// Paths
const DB_PATH = path.join(__dirname, '..', 'game.db');
const PLAYERS_CSV = path.join(__dirname, 'players.csv');
const TRANSFERS_CSV = path.join(__dirname, 'transfers.csv');

// Predefined fallbacks for legendary 90s/00s players not in modern players.csv
const LEGEND_FALLBACKS = {
  "zinedine zidane": { country: "France", position: "Midfielder", value: 130000000 },
  "ronaldo nazário": { country: "Brazil", position: "Forward", value: 140000000 },
  "ronaldo": { country: "Brazil", position: "Forward", value: 140000000 },
  "pelé": { country: "Brazil", position: "Forward", value: 150000000 },
  "diego maradona": { country: "Argentina", position: "Midfielder", value: 150000000 },
  "johan cruyff": { country: "Netherlands", position: "Forward", value: 120000000 },
  "franz beckenbauer": { country: "Germany", position: "Defender", value: 110000000 },
  "michel platini": { country: "France", position: "Midfielder", value: 100000000 },
  "marco van basten": { country: "Netherlands", position: "Forward", value: 110000000 },
  "ruud gullit": { country: "Netherlands", position: "Midfielder", value: 110000000 },
  "roberto baggio": { country: "Italy", position: "Forward", value: 100000000 },
  "paolo maldini": { country: "Italy", position: "Defender", value: 120000000 },
  "david beckham": { country: "England", position: "Midfielder", value: 90000000 },
  "luís figo": { country: "Portugal", position: "Midfielder", value: 110000000 },
  "thierry henry": { country: "France", position: "Forward", value: 110000000 },
  "dennis bergkamp": { country: "Netherlands", position: "Forward", value: 95000000 },
  "ronaldinho": { country: "Brazil", position: "Forward", value: 125000000 },
  "oliver kahn": { country: "Germany", position: "Goalkeeper", value: 115000000 },
  "alan shearer": { country: "England", position: "Forward", value: 100000000 },
  "ruud van nistelrooy": { country: "Netherlands", position: "Forward", value: 110000000 },
  "patrick vieira": { country: "France", position: "Midfielder", value: 100000000 },
  "clarence seedorf": { country: "Netherlands", position: "Midfielder", value: 100000000 },
  "samuel eto'o": { country: "Cameroon", position: "Forward", value: 120000000 },
  "pavel nedvěd": { country: "Czech Republic", position: "Midfielder", value: 105000000 },
  "hernán crespo": { country: "Argentina", position: "Forward", value: 95000000 },
  "andriy shevchenko": { country: "Ukraine", position: "Forward", value: 115000000 },
  "gabriel batistuta": { country: "Argentina", position: "Forward", value: 105000000 },
  "roy keane": { country: "Ireland", position: "Midfielder", value: 95000000 },
  "ryan giggs": { country: "Wales", position: "Midfielder", value: 105000000 },
  "paul scholes": { country: "England", position: "Midfielder", value: 100000000 },
  "eric cantona": { country: "France", position: "Forward", value: 110000000 }
};

// Junior/Youth keywords to ignore
const YOUTH_KEYWORDS = [
  'u19', 'u17', 'u18', 'u20', 'u21', 'u23', 'u22', 'u16', 'u15',
  'youth', 'yth.', 'reserves', 'b team', ' ii', ' iii', ' reserve',
  'sub-15', 'sub-17', 'sub-19', 'sub-20', 'under-', 'without club'
];

// League name mapping
const LEAGUE_NAME_MAP = {
  'english premier league': 'English Premier League',
  'premier league': 'English Premier League',
  'premier league (england)': 'English Premier League',
  'primera division': 'Spanish La Liga',
  'laliga': 'Spanish La Liga',
  'serie a': 'Italian Serie A',
  'bundesliga': 'German Bundesliga',
  'ligue 1': 'French Ligue 1',
  'super lig': 'Turkish Süper Lig',
  'eredivisie': 'Dutch Eredivisie',
  'liga portugal': 'Portuguese Primeira Liga',
  'primeira liga': 'Portuguese Primeira Liga',
  'saudi pro league': 'Saudi Pro League',
  'major league soccer': 'Major League Soccer (MLS)',
  'mls': 'Major League Soccer (MLS)'
};

function isProfessionalClub(clubName) {
  if (!clubName) return false;
  const lower = clubName.toLowerCase();
  return !YOUTH_KEYWORDS.some(k => lower.includes(k));
}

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

function cleanPosition(pos) {
  if (!pos) return 'Midfielder';
  const lower = pos.toLowerCase();
  if (lower.includes('back') || lower.includes('defender') || lower.includes('sweeper')) return 'Defender';
  if (lower.includes('midfield') || lower.includes('central') || lower.includes('attending') || lower.includes('wing')) {
    if (lower.includes('winger')) return 'Forward';
    return 'Midfielder';
  }
  if (lower.includes('forward') || lower.includes('striker') || lower.includes('attack') || lower.includes('winger')) return 'Forward';
  if (lower.includes('goalkeeper') || lower.includes('gk')) return 'Goalkeeper';
  return 'Midfielder';
}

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

// Generate sample data if transfers.csv doesn't exist
function ensureTransfersCsv() {
  if (!fs.existsSync(TRANSFERS_CSV)) {
    console.log("⚠️  transfers.csv not found in kaggle/ directory.");
    console.log("Generating a sample transfers.csv with legendary transfers for testing...");
    const headers = "club_name,player_name,position,club_involved_name,fee,transfer_movement,transfer_period,fee_cleaned,league_name,year,season,country\n";
    const rows = [
      '"Real Madrid","Zinedine Zidane","Attacking Midfield","Juventus","€77.5m","in","summer",77.5,"Spanish La Liga",2001,"2001/2002","Spain"',
      '"Juventus","Zinedine Zidane","Attacking Midfield","Bordeaux","€3.5m","in","summer",3.5,"Italian Serie A",1996,"1996/1997","Italy"',
      '"Real Madrid","Ronaldo Nazário","Centre-Forward","Inter Milan","€46.0m","in","summer",46.0,"Spanish La Liga",2002,"2002/2003","Spain"',
      '"Inter Milan","Ronaldo Nazário","Centre-Forward","Barcelona","€28.0m","in","summer",28.0,"Italian Serie A",1997,"1997/1998","Italy"',
      '"Barcelona","Ronaldo Nazário","Centre-Forward","PSV Eindhoven","€15.0m","in","summer",15.0,"Spanish La Liga",1996,"1996/1997","Spain"',
      '"Real Madrid","David Beckham","Right Midfield","Manchester United","€37.5m","in","summer",37.5,"Spanish La Liga",2003,"2003/2004","Spain"',
      '"Barcelona","Ronaldinho","Attacking Midfield","Paris Saint-Germain","€32.25m","in","summer",32.25,"Spanish La Liga",2003,"2003/2004","Spain"',
      '"AC Milan","Ronaldinho","Attacking Midfield","Barcelona","€24.15m","in","summer",24.15,"Italian Serie A",2008,"2008/2009","Italy"',
      '"Arsenal","Thierry Henry","Centre-Forward","Juventus","€16.1m","in","summer",16.1,"English Premier League",1999,"1999/2000","England"',
      '"Barcelona","Thierry Henry","Centre-Forward","Arsenal","€24.0m","in","summer",24.0,"Spanish La Liga",2007,"2007/2008","Spain"',
      '"Real Madrid","Luís Figo","Right Winger","Barcelona","€60.0m","in","summer",60.0,"Spanish La Liga",2000,"2000/2001","Spain"',
      '"Barcelona","Luís Figo","Right Winger","Sporting CP","€2.5m","in","summer",2.5,"Spanish La Liga",1995,"1995/1996","Spain"',
      '"Chelsea","Hernán Crespo","Centre-Forward","Inter Milan","€26.0m","in","summer",26.0,"English Premier League",2003,"2003/2004","England"',
      '"Lazio","Hernán Crespo","Centre-Forward","Parma","€56.8m","in","summer",56.8,"Italian Serie A",2000,"2000/2001","Italy"',
      '"Inter Milan","Hernán Crespo","Centre-Forward","Lazio","€40.0m","in","summer",40.0,"Italian Serie A",2002,"2002/2003","Italy"',
      '"Chelsea","Andriy Shevchenko","Centre-Forward","AC Milan","€43.88m","in","summer",43.88,"English Premier League",2006,"2006/2007","England"',
      '"AC Milan","Andriy Shevchenko","Centre-Forward","Dynamo Kyiv","€23.9m","in","summer",23.9,"Italian Serie A",1999,"1999/2000","Italy"',
      '"Manchester United","Roy Keane","Central Midfield","Nottingham Forest","€8.5m","in","summer",8.5,"English Premier League",1993,"1993/1994","England"',
      '"Manchester United","Paul Scholes","Central Midfield","Manchester United Youth","free","in","summer",0.0,"English Premier League",1994,"1994/1995","England"',
      '"Manchester United","Eric Cantona","Centre-Forward","Leeds United","€1.8m","in","winter",1.8,"English Premier League",1992,"1992/1993","England"'
    ].join("\n");
    fs.writeFileSync(TRANSFERS_CSV, headers + rows);
    console.log("✅ Sample transfers.csv created successfully!");
  }
}

async function main() {
  console.log("⚡ Historical Transfers Importer started...");
  ensureTransfersCsv();

  // Connect to SQLite
  const db = new sqlite3.Database(DB_PATH);
  console.log("Connected to database game.db");

  // Load existing players from the DB
  const dbPlayersMap = {};
  await new Promise((resolve) => {
    db.all("SELECT id, LOWER(name) as name_lower, name, country, position, market_value FROM players", (err, rows) => {
      if (!err && rows) {
        rows.forEach(r => {
          dbPlayersMap[r.name_lower] = {
            id: r.id,
            name: r.name,
            country: r.country,
            position: r.position,
            market_value: r.market_value
          };
        });
      }
      console.log(`Loaded ${Object.keys(dbPlayersMap).length} players from SQLite database.`);
      resolve();
    });
  });

  // Load existing teams from the DB
  const dbTeamsMap = {};
  await new Promise((resolve) => {
    db.all("SELECT id, LOWER(name) as name_lower, name FROM teams", (err, rows) => {
      if (!err && rows) {
        rows.forEach(r => {
          dbTeamsMap[r.name_lower] = r.id;
        });
      }
      console.log(`Loaded ${Object.keys(dbTeamsMap).length} teams from SQLite database.`);
      resolve();
    });
  });

  // Load players from players.csv for metadata lookups (if available)
  const csvPlayersMap = {};
  if (fs.existsSync(PLAYERS_CSV)) {
    console.log("⏳ Reading kaggle/players.csv for metadata mapping...");
    const playersRl = readline.createInterface({
      input: fs.createReadStream(PLAYERS_CSV),
      crlfDelay: Infinity
    });

    let headers = [];
    let isFirst = true;

    for await (const line of playersRl) {
      if (isFirst) {
        headers = parseCSVLine(line);
        isFirst = false;
        continue;
      }
      const row = parseCSVLine(line);
      const name = row[headers.indexOf('name')];
      const country = row[headers.indexOf('country_of_citizenship')] || 'Unknown';
      const rawPos = row[headers.indexOf('sub_position')] || row[headers.indexOf('position')] || 'Midfielder';
      const peakVal = parseInt(row[headers.indexOf('highest_market_value_in_eur')]) || 0;

      if (name) {
        const nameLower = name.toLowerCase();
        // Keep the highest value if duplicates exist
        if (!csvPlayersMap[nameLower] || peakVal > csvPlayersMap[nameLower].market_value) {
          csvPlayersMap[nameLower] = {
            country,
            position: cleanPosition(rawPos),
            market_value: peakVal
          };
        }
      }
    }
    console.log(`Loaded ${Object.keys(csvPlayersMap).length} player profiles from kaggle/players.csv`);
  } else {
    console.log("ℹ️  kaggle/players.csv not found. Nationality resolution will fallback to DB or legends map.");
  }

  // Stream transfers.csv to process players and club relations
  console.log("⏳ Processing historical transfers from kaggle/transfers.csv...");
  const transfersRl = readline.createInterface({
    input: fs.createReadStream(TRANSFERS_CSV),
    crlfDelay: Infinity
  });

  let transHeaders = [];
  let isFirstTrans = true;

  const playersToInsert = {}; // name_lower -> { name, country, position, max_fee, clubs: Set }
  const clubsToInsert = new Set(); // Cleaned club name

  for await (const line of transfersRl) {
    if (isFirstTrans) {
      transHeaders = parseCSVLine(line);
      isFirstTrans = false;
      continue;
    }

    const row = parseCSVLine(line);
    const pName = row[transHeaders.indexOf('player_name')];
    const clubA = row[transHeaders.indexOf('club_name')];
    const clubB = row[transHeaders.indexOf('club_involved_name')];
    const pos = row[transHeaders.indexOf('position')];
    const feeCleaned = parseFloat(row[transHeaders.indexOf('fee_cleaned')]) || 0;
    const leagueName = row[transHeaders.indexOf('league_name')] || '';
    const leagueCountry = row[transHeaders.indexOf('country')] || '';

    if (!pName || !clubA || !clubB) continue;

    const pNameLower = pName.toLowerCase();
    const cleanClubA = cleanClubName(clubA);
    const cleanClubB = cleanClubName(clubB);

    if (!isProfessionalClub(cleanClubA) || !isProfessionalClub(cleanClubB)) continue;

    // Collect clubs
    clubsToInsert.add(cleanClubA);
    clubsToInsert.add(cleanClubB);

    // Get player's country and position
    let country = 'Unknown';
    let position = cleanPosition(pos);
    let peakValue = feeCleaned * 1000000;

    // Check DB first
    if (dbPlayersMap[pNameLower]) {
      country = dbPlayersMap[pNameLower].country;
      position = dbPlayersMap[pNameLower].position;
      peakValue = Math.max(peakValue, dbPlayersMap[pNameLower].market_value || 0);
    }
    // Check CSV next
    else if (csvPlayersMap[pNameLower]) {
      country = csvPlayersMap[pNameLower].country;
      position = csvPlayersMap[pNameLower].position;
      peakValue = Math.max(peakValue, csvPlayersMap[pNameLower].market_value || 0);
    }
    // Check Legends fallbacks
    else if (LEGEND_FALLBACKS[pNameLower]) {
      country = LEGEND_FALLBACKS[pNameLower].country;
      position = LEGEND_FALLBACKS[pNameLower].position;
      peakValue = Math.max(peakValue, LEGEND_FALLBACKS[pNameLower].value || 0);
    }
    // Substring fallback checks (e.g. "Ronaldo Nazário" -> matches "Ronaldo" in transfers)
    else {
      // Find matching keys in fallbacks
      const matchKey = Object.keys(LEGEND_FALLBACKS).find(k => pNameLower.includes(k) || k.includes(pNameLower));
      if (matchKey) {
        country = LEGEND_FALLBACKS[matchKey].country;
        position = LEGEND_FALLBACKS[matchKey].position;
        peakValue = Math.max(peakValue, LEGEND_FALLBACKS[matchKey].value || 0);
      } else if (leagueCountry) {
        // Fallback to league country if fee is substantial
        country = leagueCountry;
      }
    }

    // Skip player if country is Unknown and transfer fee is negligible (keep DB clean)
    if (country === 'Unknown' && feeCleaned < 5.0) {
      continue;
    }

    if (!playersToInsert[pNameLower]) {
      playersToInsert[pNameLower] = {
        name: pName,
        country,
        position,
        market_value: peakValue,
        clubs: new Set()
      };
    } else {
      // Accumulate the maximum transfer fee seen as a proxy of highest value
      playersToInsert[pNameLower].market_value = Math.max(playersToInsert[pNameLower].market_value, peakValue);
    }

    // Accumulate clubs player played for
    playersToInsert[pNameLower].clubs.add(cleanClubA);
    playersToInsert[pNameLower].clubs.add(cleanClubB);
  }

  console.log(`Parsed ${Object.keys(playersToInsert).length} qualified historical players and ${clubsToInsert.size} clubs.`);

  // 1. Insert missing teams in SQLite
  console.log("💾 Inserting missing teams into DB...");
  await new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION;");
      const insertTeamStmt = db.prepare("INSERT OR IGNORE INTO teams (name, league) VALUES (?, ?);");
      
      let insertedCount = 0;
      clubsToInsert.forEach(clubName => {
        const clubLower = clubName.toLowerCase();
        if (!dbTeamsMap[clubLower]) {
          // Heuristically map a league or set to Other
          let league = "Other Professional Leagues";
          Object.entries(LEAGUE_NAME_MAP).forEach(([key, val]) => {
            if (clubLower.includes(key)) {
              league = val;
            }
          });
          insertTeamStmt.run(clubName, league);
          insertedCount++;
        }
      });

      insertTeamStmt.finalize();
      db.run("COMMIT;", (err) => {
        if (err) {
          console.error("Rollback teams transaction due to error:", err);
          db.run("ROLLBACK;");
          reject(err);
        } else {
          console.log(`✅ Teams synced! Added ${insertedCount} new clubs.`);
          resolve();
        }
      });
    });
  });

  // Re-fetch all teams to build a complete club name -> SQLite ID mapping
  const allTeamsMap = {};
  await new Promise((resolve) => {
    db.all("SELECT id, LOWER(name) as name_lower FROM teams", (err, rows) => {
      if (!err && rows) {
        rows.forEach(r => {
          allTeamsMap[r.name_lower] = r.id;
        });
      }
      resolve();
    });
  });

  // 2. Insert players & establish junctions
  console.log("💾 Inserting players and career relations into DB...");
  await new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION;");
      
      const insertPlayerStmt = db.prepare(`
        INSERT OR REPLACE INTO players (name, country, position, market_value)
        VALUES (?, ?, ?, ?);
      `);
      
      const insertRelationStmt = db.prepare(`
        INSERT OR IGNORE INTO player_teams (player_id, team_id)
        VALUES (?, ?);
      `);

      let playersSaved = 0;
      let relationsSaved = 0;

      // Handle async mapping and insertion logic
      const playerPromises = Object.entries(playersToInsert).map(([nameLower, pData]) => {
        return new Promise((resPlayer) => {
          // Insert or update player
          insertPlayerStmt.run(pData.name, pData.country, pData.position, pData.market_value, function(err) {
            if (err) {
              console.error(`Error inserting player ${pData.name}:`, err);
              return resPlayer();
            }

            // Get the player's SQLite ID
            const sqlPlayerId = this.lastID || (dbPlayersMap[nameLower] ? dbPlayersMap[nameLower].id : null);
            
            if (sqlPlayerId) {
              playersSaved++;
              
              // Now insert relations
              const relPromises = Array.from(pData.clubs).map(clubName => {
                const teamId = allTeamsMap[clubName.toLowerCase()];
                if (teamId) {
                  return new Promise((resRel) => {
                    insertRelationStmt.run(sqlPlayerId, teamId, function(err) {
                      if (!err) {
                        relationsSaved++;
                      }
                      resRel();
                    });
                  });
                }
                return Promise.resolve();
              });

              Promise.all(relPromises).then(() => resPlayer());
            } else {
              // Fallback to query ID if insert didn't return lastID (in case of REPLACE / IGNORE complications)
              db.get("SELECT id FROM players WHERE LOWER(name) = ?", [nameLower], (err, row) => {
                if (row) {
                  const queryPlayerId = row.id;
                  const relPromises = Array.from(pData.clubs).map(clubName => {
                    const teamId = allTeamsMap[clubName.toLowerCase()];
                    if (teamId) {
                      return new Promise((resRel) => {
                        insertRelationStmt.run(queryPlayerId, teamId, function(err) {
                          if (!err) {
                            relationsSaved++;
                          }
                          resRel();
                        });
                      });
                    }
                    return Promise.resolve();
                  });
                  Promise.all(relPromises).then(() => resPlayer());
                } else {
                  resPlayer();
                }
              });
            }
          });
        });
      });

      Promise.all(playerPromises).then(() => {
        insertPlayerStmt.finalize();
        insertRelationStmt.finalize();
        
        db.run("COMMIT;", (commitErr) => {
          if (commitErr) {
            console.error("Rollback players transaction due to error:", commitErr);
            db.run("ROLLBACK;");
            reject(commitErr);
          } else {
            console.log(`✅ Success! Synced ${playersSaved} historical player profiles.`);
            console.log(`✅ Established ${relationsSaved} team career relationships.`);
            resolve();
          }
        });
      }).catch(err => {
        db.run("ROLLBACK;");
        reject(err);
      });
    });
  });

  db.close();
  console.log("🎉 Historical Transfer import complete!");
}

main().catch(err => {
  console.error("❌ Fatal error during import:", err);
});
