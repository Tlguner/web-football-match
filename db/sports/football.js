/**
 * Football sport configuration (exact baseline rules & constants).
 * All sport-specific constants live strictly under db/sports/.
 */

const easyLeagues = [
  "English Premier League",
  "Spanish La Liga",
  "Italian Serie A",
  "German Bundesliga",
  "French Ligue 1",
];

const normalLeagues = [
  ...easyLeagues,
  "Saudi Pro League",
  "Major League Soccer (MLS)",
  "Dutch Eredivisie",
  "Portuguese Primeira Liga",
  "Turkish Süper Lig",
];

// Easy mode: only these globally iconic clubs — guarantees recognizable players as answers
// Names must match EXACTLY as stored in the Kaggle-imported database
const eliteClubs = [
  "Real Madrid",
  "Barcelona",
  "Manchester United Football Club",
  "Manchester City Football Club",
  "Liverpool",
  "Chelsea",
  "Arsenal",
  "Tottenham Hotspur Football Club",
  "Bayern Munich",
  "Borussia Dortmund",
  "Juventus",
  "AC Milan",
  "Football Club Internazionale Milano S.p.A.",
  "Paris Saint-Germain Football Club",
  "Club Atlético de Madrid S.A.D.",
  "Sevilla Fútbol Club S.A.D.",
  "Bayer 04 Leverkusen Fußball",
  "Benfica",
  "Futebol Clube do Porto",
  "Borussia Verein für Leibesübungen 1900 Mönchengladbach",
];

const PUZZLE_IGNORE_LIST = new Set([
  "without club",
  "retired",
  "unknown",
  "own youth",
  "youth",
  "own u19",
  "own u17",
  "career break",
  "disqualification",
  "ban",
  "suspended",
]);

function cleanTransferClubName(name) {
  if (!name) return "";
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  if (
    PUZZLE_IGNORE_LIST.has(lower) ||
    lower.includes("academy") ||
    lower.includes("acad") ||
    lower.includes("school") ||
    lower.includes("jugend") ||
    lower.includes("jgd") ||
    lower.includes("yth") ||
    lower.includes("under-") ||
    lower.includes("u-") ||
    lower.includes("u19") ||
    lower.includes("u17") ||
    lower.includes("u18") ||
    lower.includes("u20") ||
    lower.includes("u21") ||
    lower.includes("sub-") ||
    lower.includes("junior") ||
    lower.includes("b-team") ||
    lower.includes("reserves") ||
    lower.includes("ii") ||
    lower.includes("second team")
  ) {
    return "";
  }
  return trimmed.replace(/\s*\(\d+\)\s*$/, "").trim();
}

function mapTransferTeamName(name) {
  if (!name) return "";
  const clean = name.trim().toLowerCase();

  if (clean.startsWith("paris sg") || clean === "psg" || clean.startsWith("paris saint-germain")) {
    return "paris saint-germain";
  }
  if (clean === "man utd" || clean === "manchester utd" || clean.startsWith("manchester united")) {
    return "manchester united";
  }
  if (clean === "man city" || clean === "manchester city") {
    return "manchester city";
  }
  if (clean === "leeds" || clean === "leeds united") {
    return "leeds united";
  }
  if (clean === "newcastle" || clean === "newcastle united") {
    return "newcastle united";
  }
  if (clean === "west brom" || clean === "west bromwich") {
    return "west bromwich albion";
  }
  if (clean === "bayern" || clean === "bayern munich" || clean === "bayern munchen") {
    return "bayern munich";
  }
  if (clean === "atletico" || clean === "atletico madrid") {
    return "atletico madrid";
  }
  if (clean === "inter" || clean === "inter milan" || clean === "internazionale") {
    return "internazionale";
  }
  if (clean === "spurs" || clean === "tottenham") {
    return "tottenham";
  }
  if (clean === "sporting") {
    return "sporting cp";
  }
  if (clean === "bilbao" || clean === "athletic bilbao") {
    return "athletic bilbao";
  }
  if (clean === "gladbach" || clean === "monchengladbach") {
    return "borussia monchengladbach";
  }
  if (clean === "basel" || clean === "fc basel") {
    return "basel";
  }
  return clean;
}

module.exports = {
  key: "football",
  scoreColumn: "market_value",
  scoreUnitPlural: "Goals",
  teamMatch: "contains",
  noRepeatPlayers: false,
  journeymanCap: null,
  preferMultiTeamAnswer: true,

  easyLeagues,
  normalLeagues,
  eliteClubs,

  singleplayer: {
    recentTeamsMax: { easy: 8, normal: 14, hard: 14 },
    easyTeamPool: { type: "names", values: eliteClubs, minCommon: 2 },
    normalTeamPool: { type: "leagues", values: normalLeagues, minCommon: 2 },
    answerFilters: {
      easy: [
        { min: 40000000 },
        { min: 20000000 },
        { min: 10000000 },
        { min: 5000000 },
      ],
      normal: [
        { min: 20000000, maxExclusive: 40000000 },
        { min: 10000000 },
        { min: 5000000 },
      ],
      hard: [{ maxExclusive: 20000000 }],
    },
    distractorPrimary: {
      easy: { min: 40000000 },
      normal: { min: 20000000, maxExclusive: 40000000 },
      hard: { maxExclusive: 20000000 },
    },
    distractorFallbackHardMax: 20000000,
    distractorRandomFallback: {
      easy: { min: 25000000, requireTeamJoin: true },
      normal: { min: 10000000, maxExclusive: 40000000, requireTeamJoin: true },
      hard: { maxExclusive: 20000000, requireTeamJoin: false },
    },
  },

  puzzle: {
    minScore: 15000000,
    minDistinctTeams: 3,
    useCleanName: true,
    teamLookupMode: "fuzzy",
    cleanTransferClubName,
    mapTransferTeamName,
  },

  regionGroups: {
    europe: [
      "English Premier League",
      "Spanish La Liga",
      "Italian Serie A",
      "German Bundesliga",
      "French Ligue 1",
      "Dutch Eredivisie",
      "Portuguese Primeira Liga",
      "Turkish Süper Lig",
    ],
    asia: ["Saudi Pro League"],
    americas: ["Major League Soccer (MLS)"],
  },

  regionLabels: {
    europe: "Europe",
    asia: "Asia & Middle East",
    americas: "Americas (MLS)",
  },

  customDifficultyThresholds: {
    famous: 10000000,
    elite: 30000000,
  },

  damageTiers: [
    { minScore: 80000000, damage: 400, tier: "Elite / Superstar" },
    { minScore: 40000000, damage: 600, tier: "Star" },
    { minScore: 20000000, damage: 800, tier: "Known / Established" },
    { minScore: 10000000, damage: 1000, tier: "Standard" },
    { minScore: 3000000, damage: 1200, tier: "Difficult" },
    { minScore: -Infinity, damage: 1500, tier: "Obscure / Hard" },
  ],

  botNames: [
    "Bot Guardiola",
    "Bot Ancelotti",
    "Bot Klopp",
    "Bot Mourinho",
    "Bot Zidane",
    "Bot Arteta",
    "Bot Inzaghi",
  ],

  botTeams: [
    "Real Madrid",
    "Barcelona",
    "Manchester United Football Club",
    "Manchester City Football Club",
    "Liverpool",
    "Chelsea",
    "Arsenal",
    "Bayern Munich",
    "Borussia Dortmund",
    "Juventus",
    "AC Milan",
    "Football Club Internazionale Milano S.p.A.",
    "Paris Saint-Germain Football Club",
    "Club Atlético de Madrid S.A.D.",
  ],
};
