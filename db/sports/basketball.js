/**
 * Basketball sport configuration.
 * All sport-specific constants live strictly under db/sports/.
 * popularity_score = max(0, 10000 - fame_rank), where top player is 9999.
 */

const easyLeagues = ["Eastern Conference", "Western Conference"];
const normalLeagues = ["Eastern Conference", "Western Conference"];
const eliteClubs = [];

module.exports = {
  key: "basketball",
  scoreColumn: "popularity_score",
  scoreUnitPlural: "Points",
  teamMatch: "exact",
  noRepeatPlayers: true,
  journeymanCap: { minTeams: 8, maxDamage: 600 },
  preferMultiTeamAnswer: false,

  easyLeagues,
  normalLeagues,
  eliteClubs,

  singleplayer: {
    recentTeamsMax: { easy: 8, normal: 10, hard: 10 },
    easyTeamPool: { type: "all", values: [], minCommon: 2 },
    normalTeamPool: { type: "all", values: [], minCommon: 2 },
    answerFilters: {
      easy: [
        { min: 9750 },
        { min: 9500 },
        { min: 9000 },
      ],
      normal: [
        { min: 9000, maxExclusive: 9750 },
        { min: 9000 },
      ],
      hard: [{ maxExclusive: 9000 }],
    },
    distractorPrimary: {
      easy: { min: 9500 },
      normal: { min: 9000, maxExclusive: 9750 },
      hard: { maxExclusive: 9000 },
    },
    distractorFallbackHardMax: 9000,
    distractorRandomFallback: {
      easy: { min: 9500, requireTeamJoin: true },
      normal: { min: 9000, maxExclusive: 9750, requireTeamJoin: true },
      hard: { maxExclusive: 9000, requireTeamJoin: false },
    },
  },

  puzzle: {
    minScore: 9500,
    minDistinctTeams: 3,
    useCleanName: false,
    teamLookupMode: "exact",
  },

  regionGroups: {
    east: ["Eastern Conference"],
    west: ["Western Conference"],
  },

  regionLabels: {
    east: "Eastern Conference",
    west: "Western Conference",
    "Eastern Conference": "Eastern Conference",
    "Western Conference": "Western Conference",
  },

  customDifficultyThresholds: {
    famous: 9500,
    elite: 9750,
  },

  damageTiers: [
    { minScore: 9900, damage: 400, tier: "Superstar" },
    { minScore: 9750, damage: 600, tier: "All-Pro" },
    { minScore: 9500, damage: 800, tier: "All-Star" },
    { minScore: 9000, damage: 1000, tier: "Starter" },
    { minScore: 8000, damage: 1200, tier: "Rotation" },
    { minScore: -Infinity, damage: 1500, tier: "Deep Bench" },
  ],

  botNames: [
    "Bot Rookie",
    "Bot Sixth Man",
    "Bot Coach",
    "Bot Playmaker",
    "Bot Captain",
    "Bot Scout",
    "Bot Hoops",
  ],

  botTeams: [
    "Boston Celtics",
    "Los Angeles Lakers",
    "Chicago Bulls",
    "Miami Heat",
    "Golden State Warriors",
    "San Antonio Spurs",
    "New York Knicks",
    "Philadelphia 76ers",
    "Dallas Mavericks",
    "Denver Nuggets",
  ],
};
