#!/usr/bin/env node
/**
 * Source-agnostic CSV importer for any registered sport.
 * Usage:
 *   node scripts/import_sport.js --sport basketball --dir data/basketball [--replace] [--confirm]
 *
 * Expected CSV files inside --dir:
 *   - teams.csv:            sport,external_id,name,league
 *   - players.csv:          sport,external_id,name,position,birth_date,fame_rank,popularity_score,team_count
 *   - player_teams.csv:     player_external_id,team_external_id,...
 *   - player_transfers.csv: player_external_id,step,from_team_external_id,to_team_external_id,season
 *
 * Safety:
 *   Prints the target PostgreSQL hostname first and exits WITHOUT modifying anything
 *   unless --confirm is explicitly provided.
 */

const fs = require("fs");
const path = require("path");

// Safe, lightweight .env loader (only sets keys not already present in process.env)
function loadEnvIfPresent() {
  try {
    const envPath = path.join(__dirname, "..", ".env");
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed
        .slice(eqIdx + 1)
        .trim()
        .replace(/^['"]|['"]$/g, "");
      if (key && !process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch (err) {
    console.warn("[import_sport] Warning: failed to read .env:", err.message);
  }
}

/**
 * Minimal RFC-4180 CSV parser (handles quoted fields, escaped quotes, BOM, CRLF/LF).
 */
function parseCsv(content) {
  const text = content.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  const records = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    if (cols.length === 1 && cols[0].trim() === "") continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = cols[c] !== undefined ? cols[c].trim() : "";
    }
    records.push(obj);
  }
  return records;
}

function readCsvFile(dir, filename) {
  const fullPath = path.join(dir, filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Required CSV file not found: ${fullPath}`);
  }
  return parseCsv(fs.readFileSync(fullPath, "utf8"));
}

function parseCliArgs(argv) {
  const opts = {
    sport: null,
    dir: null,
    replace: false,
    confirm: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--sport" && argv[i + 1]) {
      opts.sport = argv[++i].trim().toLowerCase();
    } else if (arg.startsWith("--sport=")) {
      opts.sport = arg.slice("--sport=".length).trim().toLowerCase();
    } else if (arg === "--dir" && argv[i + 1]) {
      opts.dir = argv[++i];
    } else if (arg.startsWith("--dir=")) {
      opts.dir = arg.slice("--dir=".length);
    } else if (arg === "--replace") {
      opts.replace = true;
    } else if (arg === "--confirm") {
      opts.confirm = true;
    }
  }
  return opts;
}

function getSafeTargetHost(connectionString) {
  if (!connectionString) return "(DATABASE_URL not set)";
  try {
    const parsed = new URL(connectionString);
    const dbName = (parsed.pathname || "").replace(/^\//, "") || "(default)";
    return `${parsed.hostname}${parsed.port ? ":" + parsed.port : ""} / db=${dbName}`;
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}

/**
 * Imports a sport's 4 CSV tables inside a single PostgreSQL transaction.
 * Safe to re-run (idempotent upsert on (sport, external_id) + rebuild of player_teams & player_transfers).
 * Never touches other sports or user statistics.
 */
async function importSportFromDir({ sport, dir, replace = false, pool }) {
  const { getSport } = require("../db/sports");
  // Ensure the sport is registered before modifying anything
  getSport(sport);

  const resolvedDir = path.resolve(dir);
  const teamRows = readCsvFile(resolvedDir, "teams.csv");
  const playerRows = readCsvFile(resolvedDir, "players.csv");
  const playerTeamRows = readCsvFile(resolvedDir, "player_teams.csv");
  const transferRows = readCsvFile(resolvedDir, "player_transfers.csv");

  // Validate all 4 CSVs BEFORE touching the database (protects --replace from wiping data on bad input)
  if (teamRows.length === 0) {
    throw new Error("Validation failed: teams.csv is empty.");
  }
  if (playerRows.length === 0) {
    throw new Error("Validation failed: players.csv is empty.");
  }
  if (playerTeamRows.length === 0) {
    throw new Error("Validation failed: player_teams.csv is empty.");
  }
  if (transferRows.length === 0) {
    throw new Error("Validation failed: player_transfers.csv is empty.");
  }

  for (let i = 0; i < teamRows.length; i++) {
    const rowSport = String(teamRows[i].sport || "").trim().toLowerCase();
    if (rowSport !== sport) {
      throw new Error(
        `Validation failed: teams.csv row ${i + 2} has sport "${rowSport}", expected "${sport}".`
      );
    }
  }

  for (let i = 0; i < playerRows.length; i++) {
    const rowSport = String(playerRows[i].sport || "").trim().toLowerCase();
    if (rowSport !== sport) {
      throw new Error(
        `Validation failed: players.csv row ${i + 2} has sport "${rowSport}", expected "${sport}".`
      );
    }
  }

  const dbModule = require("../db/db");
  const pgPool = pool || dbModule.getPool();
  const client = await pgPool.connect();

  try {
    await client.query("BEGIN");

    if (replace) {
      await client.query("DELETE FROM daily_challenges WHERE sport = $1", [sport]);
      await client.query(
        "DELETE FROM player_transfers WHERE player_id IN (SELECT id FROM players WHERE sport = $1)",
        [sport]
      );
      await client.query(
        "DELETE FROM player_teams WHERE player_id IN (SELECT id FROM players WHERE sport = $1) OR team_id IN (SELECT id FROM teams WHERE sport = $1)",
        [sport]
      );
      await client.query("DELETE FROM players WHERE sport = $1", [sport]);
      await client.query("DELETE FROM teams WHERE sport = $1", [sport]);
    }

    // 1. Upsert teams by (sport, external_id)
    const teamExtToId = new Map();
    const teamExtToName = new Map();
    for (const row of teamRows) {
      const extId = row.external_id;
      const name = row.name;
      const league = row.league || "";
      if (!extId || !name) continue;

      const res = await client.query(
        `INSERT INTO teams (sport, external_id, name, league)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (sport, external_id) WHERE external_id IS NOT NULL
         DO UPDATE SET name = EXCLUDED.name, league = EXCLUDED.league
         RETURNING id`,
        [sport, extId, name, league]
      );
      teamExtToId.set(extId, res.rows[0].id);
      teamExtToName.set(extId, name);
    }

    // 2. Upsert players by (sport, external_id)
    //    market_value = 0, country = '' as required for popularity_score-based sports
    const playerExtToId = new Map();
    const PLAYER_CHUNK = 250;
    const dedupedPlayerMap = new Map();
    for (const r of playerRows) {
      if (r.external_id && r.name) dedupedPlayerMap.set(r.external_id, r);
    }
    const validPlayers = Array.from(dedupedPlayerMap.values());
    for (let i = 0; i < validPlayers.length; i += PLAYER_CHUNK) {
      const chunk = validPlayers.slice(i, i + PLAYER_CHUNK);
      const values = [];
      const params = [];
      let pIdx = 1;
      for (const row of chunk) {
        const popScore =
          row.popularity_score !== "" && row.popularity_score !== undefined
            ? parseInt(row.popularity_score, 10)
            : null;
        values.push(`($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, '', 0, $${pIdx++})`);
        params.push(
          sport,
          row.external_id,
          row.name,
          row.position || "",
          Number.isFinite(popScore) ? popScore : null
        );
      }
      const res = await client.query(
        `INSERT INTO players (sport, external_id, name, position, country, market_value, popularity_score)
         VALUES ${values.join(", ")}
         ON CONFLICT (sport, external_id) WHERE external_id IS NOT NULL
         DO UPDATE SET
           name = EXCLUDED.name,
           position = EXCLUDED.position,
           country = EXCLUDED.country,
           market_value = EXCLUDED.market_value,
           popularity_score = EXCLUDED.popularity_score
         RETURNING id, external_id`,
        params
      );
      for (const r of res.rows) {
        playerExtToId.set(r.external_id, r.id);
      }
    }

    // 3. Rebuild player_teams & player_transfers strictly for this sport
    await client.query(
      "DELETE FROM player_teams WHERE player_id IN (SELECT id FROM players WHERE sport = $1)",
      [sport]
    );
    await client.query(
      "DELETE FROM player_transfers WHERE player_id IN (SELECT id FROM players WHERE sport = $1)",
      [sport]
    );

    const ptPairs = [];
    for (const row of playerTeamRows) {
      const pId = playerExtToId.get(row.player_external_id);
      const tId = teamExtToId.get(row.team_external_id);
      if (pId && tId) {
        ptPairs.push([pId, tId]);
      }
    }

    const PT_CHUNK = 500;
    for (let i = 0; i < ptPairs.length; i += PT_CHUNK) {
      const chunk = ptPairs.slice(i, i + PT_CHUNK);
      const values = [];
      const params = [];
      let pIdx = 1;
      for (const [pId, tId] of chunk) {
        values.push(`($${pIdx++}, $${pIdx++})`);
        params.push(pId, tId);
      }
      await client.query(
        `INSERT INTO player_teams (player_id, team_id)
         VALUES ${values.join(", ")}
         ON CONFLICT (player_id, team_id) DO NOTHING`,
        params
      );
    }

    const transferValues = [];
    for (const row of transferRows) {
      const pId = playerExtToId.get(row.player_external_id);
      const toName = teamExtToName.get(row.to_team_external_id);
      if (!pId || !toName) continue;

      const fromName = row.from_team_external_id
        ? teamExtToName.get(row.from_team_external_id) || row.from_team_external_id
        : "";
      const season = String(row.season || "").trim();
      const stepNum = parseInt(row.step, 10);
      const stepStr = Number.isFinite(stepNum) ? String(stepNum).padStart(2, "0") : "00";
      const transferDate = season ? `${season}-${stepStr}` : stepStr;

      transferValues.push([pId, fromName, toName, transferDate, season]);
    }

    const TR_CHUNK = 500;
    for (let i = 0; i < transferValues.length; i += TR_CHUNK) {
      const chunk = transferValues.slice(i, i + TR_CHUNK);
      const values = [];
      const params = [];
      let pIdx = 1;
      for (const [pId, fromName, toName, transferDate, season] of chunk) {
        values.push(`($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++})`);
        params.push(pId, fromName, toName, transferDate, season);
      }
      await client.query(
        `INSERT INTO player_transfers (player_id, from_team_name, to_team_name, transfer_date, season_name)
         VALUES ${values.join(", ")}`,
        params
      );
    }

    await client.query("COMMIT");

    return {
      sport,
      teams: teamExtToId.size,
      players: playerExtToId.size,
      playerTeams: ptPairs.length,
      transfers: transferValues.length,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function main() {
  loadEnvIfPresent();
  const opts = parseCliArgs(process.argv.slice(2));

  if (!opts.sport || !opts.dir) {
    console.error(
      "Usage: node scripts/import_sport.js --sport <sport> --dir <csv_dir> [--replace] [--confirm]"
    );
    process.exit(1);
  }

  const targetHost = getSafeTargetHost(process.env.DATABASE_URL);
  console.log(`[import_sport] Target database host: ${targetHost}`);
  console.log(
    `[import_sport] Sport: ${opts.sport} | Dir: ${path.resolve(opts.dir)} | Replace: ${opts.replace}`
  );

  if (!opts.confirm) {
    console.log(
      "[import_sport] Dry-run guard active (--confirm not passed). No changes were made to the database."
    );
    process.exit(0);
  }

  const dbModule = require("../db/db");
  try {
    await dbModule.initRuntimeTables();
    const summary = await importSportFromDir({
      sport: opts.sport,
      dir: opts.dir,
      replace: opts.replace,
    });
    console.log(
      `[import_sport] Import committed successfully: ${summary.teams} teams, ${summary.players} players, ${summary.playerTeams} player_teams, ${summary.transfers} player_transfers.`
    );
  } finally {
    await dbModule.closePool();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("[import_sport] Fatal error:", err.message || err);
    process.exit(1);
  });
}

module.exports = {
  parseCsv,
  importSportFromDir,
};
