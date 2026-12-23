const football = require("./football");
const basketball = require("./basketball");

const DEFAULT_SPORT = "football";
const ALLOWED_SCORE_COLUMNS = new Set(["market_value", "popularity_score"]);

const SPORTS = {
  football,
  basketball,
};

class SportError extends Error {
  constructor(message = "Unsupported sport.") {
    super(message);
    this.name = "SportError";
    this.status = 400;
  }
}

/**
 * Returns the list of currently enabled sport keys from ENABLED_SPORTS env var.
 * Defaults to ['football'].
 */
function getEnabledSports() {
  const raw = process.env.ENABLED_SPORTS;
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return [DEFAULT_SPORT];
  }
  const parsed = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && Object.prototype.hasOwnProperty.call(SPORTS, s));
  return parsed.length > 0 ? Array.from(new Set(parsed)) : [DEFAULT_SPORT];
}

/**
 * Returns the sport config object for a registered sport key.
 */
function getSport(key) {
  if (typeof key !== "string" || !Object.prototype.hasOwnProperty.call(SPORTS, key)) {
    throw new SportError("Unsupported sport.");
  }
  return SPORTS[key];
}

/**
 * Validates and normalizes a sport parameter from HTTP query / Socket handshake.
 * - undefined, null, or empty string -> 'football' (default)
 * - non-string, unknown, or disabled sport -> throws SportError (400)
 */
function parseSport(value) {
  let normalized;
  if (value === undefined || value === null || value === "") {
    normalized = DEFAULT_SPORT;
  } else if (typeof value !== "string") {
    throw new SportError("Unsupported sport.");
  } else {
    normalized = value.trim().toLowerCase();
    if (!normalized) {
      normalized = DEFAULT_SPORT;
    }
  }

  if (!Object.prototype.hasOwnProperty.call(SPORTS, normalized)) {
    throw new SportError("Unsupported sport.");
  }

  const enabled = getEnabledSports();
  if (!enabled.includes(normalized)) {
    throw new SportError("Unsupported sport.");
  }

  return normalized;
}

/**
 * Express route helper: parses req.query.sport or responds 400 {"error":"Unsupported sport."}.
 */
function parseSportOrRespond(value, res) {
  try {
    return parseSport(value);
  } catch (err) {
    res.status(400).json({ error: "Unsupported sport." });
    return null;
  }
}

/**
 * Returns a strictly allowlisted SQL column name from the sport config (never from user input).
 */
function getSafeScoreColumn(sportKey) {
  const cfg = getSport(sportKey);
  if (!ALLOWED_SCORE_COLUMNS.has(cfg.scoreColumn)) {
    throw new Error(`Unsafe scoreColumn configured for sport "${sportKey}": ${cfg.scoreColumn}`);
  }
  return cfg.scoreColumn;
}

/**
 * Strips a trailing birth-year disambiguation suffix like " (1962)" for base-name matching/dedup.
 */
function stripDisambiguationYear(name) {
  if (typeof name !== "string") return "";
  return name.replace(/\s*\(\d{4}\)\s*$/, "").trim().toLowerCase();
}

/**
 * Calculates Survival HP damage tier using sport-specific damageTiers and optional journeymanCap.
 */
function calculateDamageForSport(sportKey, scoreValue, teamCount = 0) {
  const cfg = getSport(sportKey);
  const score = Number(scoreValue) || 0;
  let result = { damage: 1500, tier: "Obscure / Hard" };
  for (const tier of cfg.damageTiers) {
    if (score >= tier.minScore) {
      result = { damage: tier.damage, tier: tier.tier };
      break;
    }
  }

  if (cfg.journeymanCap) {
    const minTeams =
      typeof cfg.journeymanCap === "object"
        ? Number(cfg.journeymanCap.minTeams)
        : Number(cfg.journeymanCap);
    const maxDamage =
      typeof cfg.journeymanCap === "object" && typeof cfg.journeymanCap.maxDamage === "number"
        ? cfg.journeymanCap.maxDamage
        : 600;
    if (Number.isFinite(minTeams) && Number(teamCount) >= minTeams && result.damage > maxDamage) {
      result = { damage: maxDamage, tier: `${result.tier} (Journeyman)` };
    }
  }

  return result;
}

/**
 * Registers a sport config dynamically (used by future sport modules and tests).
 */
function registerSport(key, config) {
  if (!key || typeof key !== "string" || !config) {
    throw new Error("Invalid sport registration.");
  }
  if (!ALLOWED_SCORE_COLUMNS.has(config.scoreColumn)) {
    throw new Error(`Invalid scoreColumn: ${config.scoreColumn}`);
  }
  SPORTS[key] = config;
}

/**
 * Unregisters a dynamically added sport config (used in test teardown).
 */
function unregisterSport(key) {
  if (key !== DEFAULT_SPORT && Object.prototype.hasOwnProperty.call(SPORTS, key)) {
    delete SPORTS[key];
  }
}

module.exports = {
  DEFAULT_SPORT,
  SportError,
  getEnabledSports,
  getSport,
  parseSport,
  parseSportOrRespond,
  getSafeScoreColumn,
  stripDisambiguationYear,
  calculateDamageForSport,
  registerSport,
  unregisterSport,
};
