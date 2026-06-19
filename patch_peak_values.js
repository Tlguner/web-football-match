/**
 * Peak Market Value Patcher
 * 
 * Uses player_valuations.csv (historical records) to find each player's
 * PEAK (all-time highest) market value and update the DB.
 * 
 * This is much more accurate than players.csv snapshot:
 *   - Ronaldo peak ~€120M → correctly marks him as elite
 *   - Not penalized for being older / lower current value
 * 
 * Run: node patch_peak_values.js
 */

const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const DB_PATH          = path.join(__dirname, 'game.db');
const VALUATIONS_CSV   = path.join(__dirname, 'kaggle', 'player_valuations.csv');
const PLAYERS_CSV      = path.join(__dirname, 'kaggle', 'players.csv');

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { inQuotes = !inQuotes; }
    else if (ch === ',' && !inQuotes) { result.push(current.trim()); current = ''; }
    else { current += ch; }
  }
  result.push(current.trim());
  return result;
}

async function main() {
  console.log('🚀 Peak Market Value Patcher started...\n');

  // ── Step 1: Parse player_valuations.csv → peak value per player_id ─────────
  console.log('📈 Step 1: Reading historical valuations to find peak values...');
  const peakValueByPlayerId = new Map(); // player_id (string) → peak EUR value

  const vlRl = readline.createInterface({
    input: fs.createReadStream(VALUATIONS_CSV),
    crlfDelay: Infinity
  });

  let vlHeaders = [];
  let isFirstVL = true;
  let rowCount = 0;

  for await (const line of vlRl) {
    if (isFirstVL) { vlHeaders = parseCSVLine(line); isFirstVL = false; continue; }
    const row = parseCSVLine(line);
    const playerId = row[vlHeaders.indexOf('player_id')];
    const value = parseInt(row[vlHeaders.indexOf('market_value_in_eur')]) || 0;

    if (playerId && value > 0) {
      const existing = peakValueByPlayerId.get(playerId) || 0;
      if (value > existing) peakValueByPlayerId.set(playerId, value);
    }
    rowCount++;
  }

  console.log(`  ✅ Processed ${rowCount.toLocaleString()} valuation records.`);
  console.log(`  Found peak values for ${peakValueByPlayerId.size.toLocaleString()} unique players.`);

  // Show top 10 peak values (for verification)
  const topPeaks = [...peakValueByPlayerId.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  console.log('  Top 5 peak values by player_id:');
  topPeaks.forEach(([id, val]) => console.log(`    ID ${id}: €${(val / 1e6).toFixed(1)}M`));

  // ── Step 2: Parse players.csv → map player_id → player_name ─────────────────
  console.log('\n👤 Step 2: Mapping player IDs to names...');
  const playerIdToName = new Map(); // player_id (string) → name

  const plRl = readline.createInterface({
    input: fs.createReadStream(PLAYERS_CSV),
    crlfDelay: Infinity
  });

  let plHeaders = [];
  let isFirstPL = true;

  for await (const line of plRl) {
    if (isFirstPL) { plHeaders = parseCSVLine(line); isFirstPL = false; continue; }
    const row = parseCSVLine(line);
    const playerId = row[plHeaders.indexOf('player_id')];
    const name     = row[plHeaders.indexOf('name')];
    if (playerId && name) playerIdToName.set(playerId, name);
  }
  console.log(`  ✅ Loaded ${playerIdToName.size.toLocaleString()} player ID→name mappings.`);

  // ── Step 3: Build name → peak value map ──────────────────────────────────────
  console.log('\n🔗 Step 3: Joining data...');
  const peakValueByName = new Map(); // player name → peak EUR value

  for (const [playerId, peakValue] of peakValueByPlayerId) {
    const name = playerIdToName.get(playerId);
    if (name) {
      const existing = peakValueByName.get(name) || 0;
      if (peakValue > existing) peakValueByName.set(name, peakValue);
    }
  }
  console.log(`  ✅ ${peakValueByName.size.toLocaleString()} players have peak values with known names.`);

  // Show top 10 named peaks (verification)
  const topNamed = [...peakValueByName.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  console.log('  Top 10 peak values by name:');
  topNamed.forEach(([name, val]) => console.log(`    ${name}: €${(val / 1e6).toFixed(1)}M`));

  // ── Step 4: Update DB ─────────────────────────────────────────────────────────
  console.log('\n💾 Step 4: Updating database...');
  const db = await open({ filename: DB_PATH, driver: sqlite3.Database });

  // Ensure column exists (safe)
  try {
    await db.run('ALTER TABLE players ADD COLUMN market_value INTEGER DEFAULT 0;');
    console.log('  market_value column created (was missing).');
  } catch { /* already exists */ }

  let updated = 0;
  let notFound = 0;

  await db.run('BEGIN TRANSACTION');
  for (const [name, peakValue] of peakValueByName) {
    const res = await db.run(
      'UPDATE players SET market_value = ? WHERE name = ?',
      [peakValue, name]
    );
    if (res.changes > 0) updated++;
    else notFound++;
  }
  await db.run('COMMIT');

  // ── Verification ──────────────────────────────────────────────────────────────
  const stats = await db.get(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN market_value > 0 THEN 1 ELSE 0 END) as with_value,
           MAX(market_value) as max_val,
           CAST(AVG(CASE WHEN market_value > 0 THEN market_value END) AS INTEGER) as avg_val
    FROM players
  `);

  // Show top 10 players in our DB by peak value
  const topInDb = await db.all(`
    SELECT name, country, market_value
    FROM players
    WHERE market_value > 0
    ORDER BY market_value DESC
    LIMIT 15
  `);

  await db.close();

  console.log(`\n📊 Results:`);
  console.log(`  DB players matched & updated : ${updated.toLocaleString()}`);
  console.log(`  In valuations but not in DB  : ${notFound.toLocaleString()} (filtered out at import)`);
  console.log(`  Players total in DB          : ${stats.total.toLocaleString()}`);
  console.log(`  Players with peak value      : ${stats.with_value.toLocaleString()}`);
  console.log(`  Peak value (max)             : €${(stats.max_val / 1e6).toFixed(1)}M`);
  console.log(`  Average peak value           : €${(stats.avg_val / 1e6).toFixed(2)}M`);

  console.log('\n🏆 Top 15 players in DB by peak market value:');
  topInDb.forEach((p, i) =>
    console.log(`  ${String(i + 1).padStart(2)}. ${p.name} (${p.country}) — €${(p.market_value / 1e6).toFixed(1)}M`)
  );

  console.log('\n🎉 Peak value patch complete!');
}

main().catch(err => {
  console.error('❌ Patch failed:', err);
  process.exit(1);
});
