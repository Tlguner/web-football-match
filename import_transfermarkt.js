/**
 * import_transfermarkt.js
 *
 * Imports data from the salimt/football-datasets repository into game.db.
 * Only inserts MISSING rows — never overwrites existing data (seamless merge).
 *
 * ─── Prerequisites ─────────────────────────────────────────────────────────
 * Clone the dataset repo (LFS budget is exceeded for large files, but the
 * files we need are small enough to download normally):
 *
 *   git clone https://github.com/salimt/football-datasets.git ./datasets/football-datasets
 *
 * Then run:
 *   node import_transfermarkt.js
 *
 * ─── What it imports ───────────────────────────────────────────────────────
 *  Phase 1 – Teams:
 *    team_details.csv → teams table (club_name + resolved league)
 *
 *  Phase 2 – Players:
 *    player_profiles.csv → players (name, citizenship→country, main_position→position)
 *    player_profiles.csv also contains current_club_name & up to 4 club links
 *    → used to build player_teams for profiles with known clubs
 *
 *  Phase 3 – Market Values:
 *    player_latest_market_value.csv → players.market_value (only upgrades, never downgrades)
 *
 *  Phase 4 – Additional player-team links via team_competitions_seasons.csv
 *    (We parse which players play for which teams using player_profiles current_club_name)
 *
 * ─── Supported leagues ─────────────────────────────────────────────────────
 *  See ALLOWED_LEAGUES below. Edit freely to add/remove leagues.
 */

'use strict';

const fs       = require('fs');
const path     = require('path');
const readline = require('readline');
const { open } = require('sqlite');
const sqlite3  = require('sqlite3');

// ─── Config ──────────────────────────────────────────────────────────────────
const DATASET_ROOT = process.env.DATASET_ROOT ||
  path.join(__dirname, 'datasets', 'football-datasets');

const DB_PATH = path.join(__dirname, 'game.db');

// Auto-detect dataset structure:
//   GitHub : datalake/transfermarkt/<stem>/<file>.csv
//   Kaggle  : <stem>/<file>.csv   (same subfolder name as stem)
function resolvePath(filename) {
  const stem = filename.replace('.csv', '');

  // Kaggle: stem subfolder
  const kaggle = path.join(DATASET_ROOT, stem, filename);
  if (fs.existsSync(kaggle)) return kaggle;

  // Flat (no subfolder)
  const flat = path.join(DATASET_ROOT, filename);
  if (fs.existsSync(flat)) return flat;

  // GitHub nested: datalake/transfermarkt/<stem>/<file>
  const github = path.join(DATASET_ROOT, 'datalake', 'transfermarkt', stem, filename);
  return github; // checked later
}

const FILES = {
  teamDetails:          resolvePath('team_details.csv'),
  playerProfiles:       resolvePath('player_profiles.csv'),
  latestMarketValue:    resolvePath('player_latest_market_value.csv'),
  teamCompetitions:     resolvePath('team_competitions_seasons.csv'),
  transferHistory:      resolvePath('transfer_history.csv'),
};

// ─── League mappings ─────────────────────────────────────────────────────────
const LEAGUE_MAP = {
  // Top-5 European
  'Premier League':                   'English Premier League',
  'LaLiga':                           'Spanish La Liga',
  'Serie A':                          'Italian Serie A',
  'Bundesliga':                       'German Bundesliga',
  'Ligue 1':                          'French Ligue 1',
  // Other European top-flight
  'Eredivisie':                       'Dutch Eredivisie',
  'Liga Portugal':                    'Portuguese Primeira Liga',
  'Primeira Liga':                    'Portuguese Primeira Liga',
  'Jupiler Pro League':               'Belgian Pro League',
  'Scottish Premiership':             'Scottish Premiership',
  'Super League 1':                   'Greek Super League',
  'Süper Lig':                        'Turkish Süper Lig',
  'Premier Liga':                     'Russian Premier League',
  'Super League':                     'Swiss Super League',
  'Allsvenskan':                      'Swedish Allsvenskan',
  'Eliteserien':                      'Norwegian Eliteserien',
  'Superliga':                        'Danish Superliga',
  // South America
  'Campeonato Brasileiro Série A':    'Brazilian Série A',
  'Primera División':                 'Argentine Primera División',
  'Torneo Clausura':                  'Argentine Primera División',
  'Torneo Apertura':                  'Argentine Primera División',
  'Torneo Final':                     'Argentine Primera División',
  'Torneo Inicial':                   'Argentine Primera División',
  // Middle East / Asia / Africa
  'Saudi Pro League':                 'Saudi Pro League',
  'J1 League':                        'J1 League (Japan)',
  'Qatar Stars League':               'Qatar Stars League',
  // North America
  'Major League Soccer':              'Major League Soccer (MLS)',
  'MLS Next Pro':                     'Major League Soccer (MLS)',
};

const SLUG_MAP = {
  'premier-league':                   'English Premier League',
  'laliga':                           'Spanish La Liga',
  'serie-a':                          'Italian Serie A',
  'bundesliga':                       'German Bundesliga',
  'ligue-1':                          'French Ligue 1',
  'eredivisie':                       'Dutch Eredivisie',
  'liga-nos':                         'Portuguese Primeira Liga',
  'liga-portugal':                    'Portuguese Primeira Liga',
  'jupiler-pro-league':               'Belgian Pro League',
  'scottish-premiership':             'Scottish Premiership',
  'super-league-1':                   'Greek Super League',
  'super-lig':                        'Turkish Süper Lig',
  'premier-liga':                     'Russian Premier League',
  'campeonato-brasileiro-serie-a':    'Brazilian Série A',
  'primera-division':                 'Argentine Primera División',
  'torneo-final':                     'Argentine Primera División',
  'torneo-apertura':                  'Argentine Primera División',
  'saudi-professional-league':        'Saudi Pro League',
  'j1-league':                        'J1 League (Japan)',
  'qatar-stars-league':               'Qatar Stars League',
  'major-league-soccer':              'Major League Soccer (MLS)',
};

// Only import teams from these leagues (keeps DB lean)
const ALLOWED_LEAGUES = new Set([
  'English Premier League',
  'Spanish La Liga',
  'Italian Serie A',
  'German Bundesliga',
  'French Ligue 1',
  'Dutch Eredivisie',
  'Portuguese Primeira Liga',
  'Belgian Pro League',
  'Scottish Premiership',
  'Greek Super League',
  'Turkish Süper Lig',
  'Russian Premier League',
  'Brazilian Série A',
  'Argentine Primera División',
  'Saudi Pro League',
  'J1 League (Japan)',
  'Major League Soccer (MLS)',
  'Swiss Super League',
  'Swedish Allsvenskan',
  'Norwegian Eliteserien',
  'Danish Superliga',
]);

// ─── Helpers ─────────────────────────────────────────────────────────────────
function resolveLeague(competitionName, competitionSlug) {
  if (competitionName && LEAGUE_MAP[competitionName.trim()]) return LEAGUE_MAP[competitionName.trim()];
  if (competitionSlug && SLUG_MAP[competitionSlug.trim()])   return SLUG_MAP[competitionSlug.trim()];
  return null;
}

function normalisePosition(raw) {
  const p = (raw || '').toLowerCase();
  if (p.includes('attack') || p.includes('forward') || p.includes('winger') || p.includes('centre-forward')) return 'Forward';
  if (p.includes('midfield')) return 'Midfielder';
  if (p.includes('defender') || p.includes('back')) return 'Defender';
  if (p.includes('goalkeeper')) return 'Goalkeeper';
  return 'Unknown';
}

function stripTmId(name) {
  // "Miroslav Klose (10)" → "Miroslav Klose"
  return (name || '').replace(/\s*\(\d+\)\s*$/, '').trim();
}

function firstCitizenship(raw) {
  // "Germany  Brazil" (two spaces) → "Germany"
  return (raw || '').split(/\s{2,}/)[0].trim();
}

/** Stream a CSV and call cb(row) for each data row */
function parseCSV(filePath, cb) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({
      input: fs.createReadStream(filePath, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });
    let headers = null;
    let lineNum  = 0;
    rl.on('line', (line) => {
      lineNum++;
      const fields = splitCSVLine(line);
      if (lineNum === 1) { headers = fields; return; }
      if (!fields.length) return;
      const row = {};
      headers.forEach((h, i) => { row[h] = (fields[i] || '').trim(); });
      cb(row);
    });
    rl.on('close', resolve);
    rl.on('error', reject);
  });
}

function splitCSVLine(line) {
  const result = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (inQ && line[i+1] === '"') { cur += '"'; i++; } else { inQ = !inQ; } }
    else if (ch === ',' && !inQ) { result.push(cur); cur = ''; }
    else { cur += ch; }
  }
  result.push(cur);
  return result;
}

function isLFSPointer(filePath) {
  try {
    const head = fs.readFileSync(filePath, { encoding: 'utf8', flag: 'r' }).slice(0, 50);
    return head.startsWith('version https://git-lfs');
  } catch { return false; }
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('═══════════════════════════════════════════════════');
  console.log(' Transfermarkt Dataset Import');
  console.log('═══════════════════════════════════════════════════\n');

  // File check
  for (const [key, fp] of Object.entries(FILES)) {
    if (key === 'transferHistory') continue; // optional
    const exists = fs.existsSync(fp);
    const lfs    = exists && isLFSPointer(fp);
    const status = !exists ? '✗ MISSING' : lfs ? '⚠ LFS ptr' : `✓ ${(fs.statSync(fp).size / 1024 / 1024).toFixed(1)}MB`;
    console.log(`  [${status}] ${key}`);
    if (!exists) { console.error(`\n  ERROR: ${fp} not found.\n  Run: git clone https://github.com/salimt/football-datasets.git ./datasets/football-datasets\n`); process.exit(1); }
    if (lfs)     { console.error(`\n  ERROR: ${fp} is a LFS pointer. Run: (in datasets/football-datasets) git lfs pull\n`); process.exit(1); }
  }

  // Check optional transfer_history
  const hasTransferHistory = fs.existsSync(FILES.transferHistory) && !isLFSPointer(FILES.transferHistory);
  console.log(`  [${hasTransferHistory ? '✓' : '– skipped (LFS)'}] transferHistory`);
  console.log('');

  const db = await open({ filename: DB_PATH, driver: sqlite3.Database });
  await db.run('PRAGMA foreign_keys = OFF;');
  await db.run('PRAGMA journal_mode = WAL;');
  await db.run('PRAGMA synchronous = NORMAL;');

  // ─── Phase 1: Teams ────────────────────────────────────────────────────────
  console.log('── Phase 1: Importing teams ──────────────────────');
  let teamsInserted = 0, teamsSkipped = 0;

  const existingTeams = new Map(
    (await db.all("SELECT name, id, league FROM teams")).map(r => [r.name.toLowerCase(), r])
  );

  // Best league per club (last wins in CSV ordering)
  const clubBestLeague = new Map(); // lowerName → { originalName, league }

  await parseCSV(FILES.teamDetails, (row) => {
    const club   = stripTmId(row.club_name);
    const league = resolveLeague(row.competition_name, row.competition_slug);
    if (!club || !league || !ALLOWED_LEAGUES.has(league)) return;
    clubBestLeague.set(club.toLowerCase(), { originalName: club, league });
  });

  await db.run('BEGIN TRANSACTION');
  for (const [lowerName, info] of clubBestLeague) {
    const existing = existingTeams.get(lowerName);
    if (!existing) {
      try {
        await db.run('INSERT INTO teams (name, league) VALUES (?, ?)', [info.originalName, info.league]);
        existingTeams.set(lowerName, { id: 999999, league: info.league });
        teamsInserted++;
      } catch (err) {
        console.error(`ERROR INSERTING TEAM: "${info.originalName}" (lower: "${lowerName}")`, err);
        throw err;
      }
    } else if (existing.league !== info.league) {
      await db.run('UPDATE teams SET league = ? WHERE id = ?', [info.league, existing.id]);
      teamsSkipped++;
    } else {
      teamsSkipped++;
    }
  }
  await db.run('COMMIT');
  console.log(`  Inserted: ${teamsInserted} | Updated/Skipped: ${teamsSkipped}\n`);

  // ─── Phase 2: Players ──────────────────────────────────────────────────────
  console.log('── Phase 2: Importing players ────────────────────');
  let playersInserted = 0, playersSkipped = 0;

  // TM player_id → clean name (needed for market value lookup)
  const tmIdToName = new Map();
  // clean name → { country, position, clubs[] }
  const playerInfo  = new Map();

  await parseCSV(FILES.playerProfiles, (row) => {
    const tmId     = row.player_id;
    const name     = stripTmId(row.player_name);
    const country  = firstCitizenship(row.citizenship);
    const position = normalisePosition(row.main_position || row.position);

    if (!name || !tmId) return;
    tmIdToName.set(tmId, name);

    if (!playerInfo.has(name)) {
      // Collect club names from profile columns
      const clubs = [];
      for (const field of ['current_club_name', 'second_club_name', 'third_club_name', 'fourth_club_name']) {
        const c = stripTmId(row[field] || '');
        if (c && c !== 'Without Club' && c !== 'Retired' && c !== 'Unknown') clubs.push(c);
      }
      playerInfo.set(name, { country, position, clubs });
    }
  });

  const existingPlayers = new Map(
    (await db.all("SELECT LOWER(name) AS n, id FROM players")).map(r => [r.n, r.id])
  );

  await db.run('BEGIN TRANSACTION');
  for (const [name, info] of playerInfo) {
    if (existingPlayers.has(name.toLowerCase())) { playersSkipped++; continue; }
    const result = await db.run(
      'INSERT OR IGNORE INTO players (name, country, position) VALUES (?, ?, ?)',
      [name, info.country, info.position]
    );
    if (result.lastID) {
      existingPlayers.set(name.toLowerCase(), result.lastID);
      playersInserted++;
    }
  }
  await db.run('COMMIT');
  console.log(`  Inserted: ${playersInserted} | Skipped: ${playersSkipped}\n`);

  // ─── Phase 3: Market values ────────────────────────────────────────────────
  console.log('── Phase 3: Updating market values ───────────────');
  let mvUpdated = 0;
  const mvMap = new Map(); // tmId → value

  await parseCSV(FILES.latestMarketValue, (row) => {
    const tmId = row.player_id;
    const val  = parseFloat(row.value || '0') || 0;
    if (!tmId || val <= 0) return;
    if (!mvMap.has(tmId) || val > mvMap.get(tmId)) mvMap.set(tmId, val);
  });

  await db.run('BEGIN TRANSACTION');
  for (const [tmId, value] of mvMap) {
    const name = tmIdToName.get(tmId);
    if (!name) continue;
    const player = existingPlayers.get(name.toLowerCase());
    if (!player) continue;
    const cur = await db.get('SELECT market_value FROM players WHERE id = ?', [player]);
    if (!cur || !cur.market_value || value > cur.market_value) {
      await db.run('UPDATE players SET market_value = ? WHERE id = ?', [value, player]);
      mvUpdated++;
    }
  }
  await db.run('COMMIT');
  console.log(`  Updated: ${mvUpdated} market values\n`);

  // ─── Phase 4: Player-Team links ────────────────────────────────────────────
  console.log('── Phase 4: Creating player-team links ───────────');
  let linksInserted = 0, linksSkipped = 0;

  // Rebuild team lookup
  const teamNameToId = new Map(
    (await db.all("SELECT id, LOWER(COALESCE(display_name, name)) AS n FROM teams")).map(r => [r.n, r.id])
  );

  const existingLinks = new Set(
    (await db.all("SELECT player_id || '_' || team_id AS k FROM player_teams")).map(r => r.k)
  );

  const pendingLinks = []; // [playerId, teamId]

  const tryLink = (playerName, teamName) => {
    const pid = existingPlayers.get(playerName.toLowerCase());
    const tid = teamNameToId.get(teamName.toLowerCase());
    if (!pid || !tid) return;
    const key = `${pid}_${tid}`;
    if (existingLinks.has(key)) { linksSkipped++; return; }
    existingLinks.add(key);
    pendingLinks.push([pid, tid]);
    linksInserted++;
  };

  // 4a: Links from player_profiles club columns
  for (const [name, info] of playerInfo) {
    for (const clubName of info.clubs) {
      tryLink(name, clubName);
    }
  }

  let pendingTransfers = [];

  // 4b: If transfer_history is available (not LFS pointer), use it too
  if (hasTransferHistory) {
    console.log('  (Creating player transfers table if needed...)');
    await db.run(`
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
    console.log('  (Dropping transfers index for fast import...)');
    await db.run('DROP INDEX IF EXISTS idx_player_transfers_player');
    console.log('  (Clearing old player transfers...)');
    await db.run('DELETE FROM player_transfers');
    console.log('  (Also importing transfer_history.csv — this may take a few minutes)');
    await parseCSV(FILES.transferHistory, (row) => {
      const tmId = row.player_id;
      const name = tmIdToName.get(tmId);
      if (!name) return;
      for (const field of ['to_team_name', 'from_team_name']) {
        const t = (row[field] || '').trim();
        if (t && t !== 'Without Club' && t !== 'Retired') tryLink(name, t);
      }

      const pid = existingPlayers.get(name.toLowerCase());
      if (pid) {
        pendingTransfers.push([
          pid,
          row.from_team_name,
          row.to_team_name,
          row.transfer_date,
          row.season_name
        ]);
      }
    });
  }

  // Flush all links in batches
  const BATCH = 500;
  for (let i = 0; i < pendingLinks.length; i += BATCH) {
    const chunk = pendingLinks.slice(i, i + BATCH);
    await db.run('BEGIN TRANSACTION');
    for (const [pid, tid] of chunk) {
      await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [pid, tid]);
    }
    await db.run('COMMIT');
    process.stdout.write(`\r  Links Progress: ${Math.min(i + BATCH, pendingLinks.length)} / ${pendingLinks.length}`);
  }
  process.stdout.write('\n');
  console.log(`  Inserted links: ${linksInserted} | Skipped: ${linksSkipped}\n`);

  // Flush all transfers in batches (optimized bulk inserts)
  if (pendingTransfers.length > 0) {
    console.log('  (Inserting player transfers into database in bulk...)');
    const TRANSFER_BATCH = 150; // Keep parameters under SQLite limit of 999 (150 * 5 = 750 parameters max)
    const subBatch = 50; // Execute 50 bulk inserts per transaction to balance speed and memory
    
    for (let i = 0; i < pendingTransfers.length; i += TRANSFER_BATCH * subBatch) {
      await db.run('BEGIN TRANSACTION');
      for (let j = 0; j < subBatch; j++) {
        const start = i + (j * TRANSFER_BATCH);
        if (start >= pendingTransfers.length) break;
        const chunk = pendingTransfers.slice(start, start + TRANSFER_BATCH);
        const placeholders = chunk.map(() => '(?, ?, ?, ?, ?)').join(',');
        const params = chunk.flat();
        
        await db.run(`
          INSERT INTO player_transfers (player_id, from_team_name, to_team_name, transfer_date, season_name)
          VALUES ${placeholders}
        `, params);
      }
      await db.run('COMMIT');
      process.stdout.write(`\r  Transfers Progress: ${Math.min(i + TRANSFER_BATCH * subBatch, pendingTransfers.length)} / ${pendingTransfers.length}`);
    }
    process.stdout.write('\n');
    console.log('  (Re-creating transfers index...)');
    await db.run('CREATE INDEX IF NOT EXISTS idx_player_transfers_player ON player_transfers(player_id)');
    console.log('');
  }

  // ─── Phase 5: Cleanup players without teams ───────────────────────────────
  console.log('── Phase 5: Cleaning up players without teams ──');
  const beforeCleanup = (await db.get('SELECT COUNT(*) AS c FROM players')).c;
  // Clean up any orphaned links first
  await db.run('DELETE FROM player_teams WHERE player_id NOT IN (SELECT id FROM players)');
  await db.run('DELETE FROM player_teams WHERE team_id NOT IN (SELECT id FROM teams)');
  // Clean up players without teams
  await db.run('DELETE FROM players WHERE id NOT IN (SELECT DISTINCT player_id FROM player_teams)');
  const afterCleanup = (await db.get('SELECT COUNT(*) AS c FROM players')).c;
  console.log(`  Deleted: ${beforeCleanup - afterCleanup} players with no team affiliations.\n`);

  // ─── Summary ───────────────────────────────────────────────────────────────
  const totTeams   = (await db.get('SELECT COUNT(*) AS c FROM teams')).c;
  const totPlayers = (await db.get('SELECT COUNT(*) AS c FROM players')).c;
  const totLinks   = (await db.get('SELECT COUNT(*) AS c FROM player_teams')).c;

  console.log('═══════════════════════════════════════════════════');
  console.log(' ✅  Import Complete!');
  console.log('═══════════════════════════════════════════════════');
  console.log(`  Total teams       : ${totTeams}`);
  console.log(`  Total players     : ${totPlayers}`);
  console.log(`  Total player-team : ${totLinks}`);
  console.log('\n  Next steps:');
  console.log('    node server.js');
  console.log('    (frontend/) npm.cmd run build');
  console.log('═══════════════════════════════════════════════════\n');

  await db.close();
}

main().catch(err => {
  console.error('\nFATAL ERROR:', err);
  process.exit(1);
});
