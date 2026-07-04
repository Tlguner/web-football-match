const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { Client } = require('pg');
const path = require('path');
const fs = require('fs');

const SQLITE_DB_PATH = path.join(__dirname, '..', 'game.db');
const PG_CONN_STRING = process.env.DATABASE_URL;

if (!PG_CONN_STRING) {
  console.error("❌ Error: DATABASE_URL environment variable is missing in .env!");
  process.exit(1);
}

async function run() {
  console.log("🚀 Starting BULK database migration SQLite -> PostgreSQL (Supabase)...");
  
  // 1. Connect to SQLite
  console.log("🔌 Connecting to SQLite...");
  const sqliteDb = await open({
    filename: SQLITE_DB_PATH,
    driver: sqlite3.Database
  });
  
  // 2. Connect to PostgreSQL
  console.log("🔌 Connecting to PostgreSQL...");
  const pgClient = new Client({
    connectionString: PG_CONN_STRING,
    ssl: { rejectUnauthorized: false }
  });
  await pgClient.connect();
  console.log("✅ Connected to both databases.");

  // 3. Initialize PG Schema (Dropping existing tables to start clean and prevent conflicts/duplicates)
  console.log("📜 Resetting and initializing clean PostgreSQL schema...");
  await pgClient.query(`
    DROP TABLE IF EXISTS analytics_events CASCADE;
    DROP TABLE IF EXISTS daily_challenges CASCADE;
    DROP TABLE IF EXISTS player_transfers CASCADE;
    DROP TABLE IF EXISTS player_teams CASCADE;
    DROP TABLE IF EXISTS teams CASCADE;
    DROP TABLE IF EXISTS players CASCADE;
    DROP TABLE IF EXISTS users CASCADE;
  `);
  
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pgClient.query(schemaSql);
  console.log("✅ Schema re-initialized clean.");

  // Fetch all existing player IDs to filter out orphans in memory (super fast O(1))
  console.log("🔍 Fetching existing Player IDs from SQLite for integrity filtering...");
  const playerRows = await sqliteDb.all("SELECT id FROM players");
  const existingPlayerIds = new Set(playerRows.map(r => r.id));
  console.log(`✅ Loaded ${existingPlayerIds.size} player IDs into memory.`);

  // Fast Bulk Migrator
  async function migrateTableBulk(tableName, columns, conflictAction, rowMapper, filterFunc = null, batchSize = 1000) {
    console.log(`📦 Bulk migrating table: ${tableName}...`);
    const countRow = await sqliteDb.get(`SELECT COUNT(*) as c FROM ${tableName}`);
    const total = countRow.c;
    console.log(`📊 Total rows in SQLite: ${total}`);

    let offset = 0;
    let successCount = 0;
    let totalScanned = 0;
    const startTime = Date.now();

    while (offset < total) {
      const rows = await sqliteDb.all(`SELECT * FROM ${tableName} LIMIT ? OFFSET ?`, [batchSize, offset]);
      if (rows.length === 0) break;

      totalScanned += rows.length;
      
      const valuePlaceholders = [];
      const flatValues = [];
      let valIdx = 1;

      for (const row of rows) {
        // Apply filter (e.g. skip orphaned FK rows)
        if (filterFunc && !filterFunc(row)) {
          continue;
        }

        const rowVals = rowMapper(row);
        const placeholders = [];
        for (let i = 0; i < rowVals.length; i++) {
          placeholders.push(`$${valIdx++}`);
          flatValues.push(rowVals[i]);
        }
        valuePlaceholders.push(`(${placeholders.join(', ')})`);
      }

      // If all rows in this batch were filtered out, just continue
      if (valuePlaceholders.length > 0) {
        const query = `
          INSERT INTO ${tableName} (${columns.join(', ')})
          VALUES ${valuePlaceholders.join(', ')}
          ${conflictAction}
        `;

        await pgClient.query('BEGIN');
        try {
          await pgClient.query(query, flatValues);
          await pgClient.query('COMMIT');
          successCount += valuePlaceholders.length;
        } catch (err) {
          await pgClient.query('ROLLBACK');
          console.error(`\n❌ Error migrating batch in ${tableName} at offset ${offset}:`, err);
          throw err;
        }
      }

      const elapsed = (Date.now() - startTime) / 1000;
      const speed = Math.round(totalScanned / elapsed);
      process.stdout.write(`\rProgress: ${totalScanned} / ${total} scanned | Migrated: ${successCount} | Speed: ${speed} rows/s`);
      
      offset += batchSize;
    }
    const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n✅ Successfully migrated ${successCount} rows (skipped ${total - successCount} orphans/filtered) for table: ${tableName} in ${totalTime}s\n`);
  }

  try {
    // 4. Migrate Teams
    await migrateTableBulk(
      'teams',
      ['id', 'name', 'display_name', 'league'],
      `ON CONFLICT (id) DO UPDATE 
       SET name = EXCLUDED.name, display_name = EXCLUDED.display_name, league = EXCLUDED.league`,
      row => [row.id, row.name, row.display_name || null, row.league || null]
    );

    // 5. Migrate Players
    await migrateTableBulk(
      'players',
      ['id', 'name', 'country', 'position', 'market_value'],
      `ON CONFLICT (id) DO UPDATE 
       SET name = EXCLUDED.name, country = EXCLUDED.country, position = EXCLUDED.position, market_value = EXCLUDED.market_value`,
      row => [row.id, row.name, row.country || null, row.position || null, row.market_value || 0]
    );

    // 6. Migrate Player Teams (Junction)
    await migrateTableBulk(
      'player_teams',
      ['player_id', 'team_id'],
      `ON CONFLICT (player_id, team_id) DO NOTHING`,
      row => [row.player_id, row.team_id],
      row => existingPlayerIds.has(row.player_id), // Skip if player doesn't exist
      2000
    );

    // 7. Migrate Player Transfers
    await migrateTableBulk(
      'player_transfers',
      ['id', 'player_id', 'from_team_name', 'to_team_name', 'transfer_date', 'season_name'],
      `ON CONFLICT (id) DO UPDATE 
       SET player_id = EXCLUDED.player_id, from_team_name = EXCLUDED.from_team_name, 
           to_team_name = EXCLUDED.to_team_name, transfer_date = EXCLUDED.transfer_date, season_name = EXCLUDED.season_name`,
      row => [row.id, row.player_id, row.from_team_name || null, row.to_team_name || null, row.transfer_date || null, row.season_name || null],
      row => existingPlayerIds.has(row.player_id), // Skip if player doesn't exist (prevents foreign key violation)
      1500
    );

    // 8. Migrate Users
    await migrateTableBulk(
      'users',
      [
        'id', 'username', 'password_hash', 'avatar_url', 'mmr', 'league', 'wins', 'losses', 'created_at',
        'email', 'reset_token', 'reset_token_expires', 'singleplayer_highscore', 'otp_code', 'otp_expires',
        'is_verified', 'is_admin', 'xp', 'level'
      ],
      `ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username`,
      row => [
        row.id, row.username, row.password_hash, row.avatar_url, row.mmr, row.league, row.wins, row.losses, row.created_at,
        row.email || null, row.reset_token || null, row.reset_token_expires || null, row.singleplayer_highscore || 0,
        row.otp_code || null, row.otp_expires || null, row.is_verified || 0, row.is_admin || 0, row.xp || 0, row.level || 1
      ]
    );

    // 9. Migrate Daily Challenges
    await migrateTableBulk(
      'daily_challenges',
      ['date', 'team1_id', 'team2_id', 'player_id', 'options_json', 'created_at'],
      `ON CONFLICT (date) DO UPDATE 
       SET team1_id = EXCLUDED.team1_id, team2_id = EXCLUDED.team2_id, player_id = EXCLUDED.player_id,
           options_json = EXCLUDED.options_json, created_at = EXCLUDED.created_at`,
      row => [row.date, row.team1_id, row.team2_id, row.player_id, row.options_json, row.created_at]
    );

    // 10. Migrate Analytics Events
    await migrateTableBulk(
      'analytics_events',
      ['id', 'session_id', 'user_id', 'username', 'event_type', 'event_data', 'created_at'],
      `ON CONFLICT (id) DO UPDATE SET event_type = EXCLUDED.event_type`,
      row => [row.id, row.session_id, row.user_id, row.username, row.event_type, row.event_data, row.created_at]
    );

    console.log("🎉 Bulk Database Migration Completed Successfully!");

    // Reset sequence generators in PG
    console.log("🔄 Resetting Postgres SERIAL sequence values...");
    const serialTables = ['users', 'players', 'teams', 'player_transfers', 'analytics_events'];
    for (const table of serialTables) {
      await pgClient.query(`
        SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE(MAX(id), 1)) FROM ${table};
      `);
    }
    console.log("✅ SERIAL sequences synchronized.");

  } catch (err) {
    console.error("❌ Migration failed with error:", err);
  } finally {
    await sqliteDb.close();
    await pgClient.end();
  }
}

run();
