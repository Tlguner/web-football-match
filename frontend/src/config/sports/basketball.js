/**
 * Basketball frontend sport configuration.
 * Uses neutral "Basketball" naming (never "NBA") and unattributed gameplay tips.
 */

export function basketballFameBonus(item) {
  const score = item?.popularity_score || 0;
  return Math.min(0.7, Math.max(0, (score - 9000) / 1000) * 0.7);
}

const basketball = {
  key: "basketball",
  label: "Basketball",
  emoji: "🏀",
  pageTitle: "CrossTeam Clash - Real-Time Basketball Trivia Race",
  subtitle: "Basketball Grid Arena",
  showMarketValue: false,
  fameBonus: basketballFameBonus,

  hero: {
    headlineLine1: "Ready to Dominate",
    headlineBeforeHighlight: "the ",
    headlineHighlight: "Court",
    headlineAfterHighlight: ", Coach?",
    description:
      "CrossTeam Clash is the ultimate basketball trivia grid. Guess the players connecting teams, test your basketball knowledge in daily challenges, and rise through the competitive leagues.",
    quoteTitle: "Court Tip",
    quotes: [
      {
        text: "Each player can only be used once per multiplayer match — save versatile journeymen for tough matchups.",
        author: "",
      },
      {
        text: "In Survival mode, deeper rotation players deal higher damage, while 8+ team journeymen are capped at 600 HP.",
        author: "",
      },
      {
        text: "Watch both conferences carefully: trade-deadline moves create surprising links between East and West teams.",
        author: "",
      },
      {
        text: "Fast answers in Singleplayer and Daily Challenge earn bonus XP toward your shared account level.",
        author: "",
      },
      {
        text: "Career Puzzle timelines run chronologically — check conference hops to narrow down the missing team.",
        author: "",
      },
    ],
  },

  menu: {
    spHighscoreUnit: "Correct",
    puzzleCardDesc:
      "Guess the hidden team in a player's chronological career path timeline.",
    classicModeSubtitle: "First to Score Points",
    regionSectionLabel: "2. Conference",
    regionInitialCount: 3,
    regionMoreLabel: "+ More Conferences",
    regionMoreDesc: (remaining) => `Show remaining ${remaining} conferences`,
    regionOptions: [
      { value: "all", label: "All Teams", desc: "No limits" },
      { value: "Eastern Conference", label: "Eastern Conference", desc: "15 Teams" },
      { value: "Western Conference", label: "Western Conference", desc: "15 Teams" },
    ],
    difficultyOptions: [
      { value: "all", label: "All Players", desc: "No limits" },
      { value: "famous", label: "Famous Only", desc: "Top 500 Players" },
      { value: "elite", label: "Elite Only", desc: "Top 250 Players" },
    ],
    targetScoreSectionLabel: "5. Target Score (Points)",
    targetScoreOptions: [
      { value: 1, label: "1 Point", desc: "Sudden Death" },
      { value: 3, label: "3 Points", desc: "Standard" },
      { value: 5, label: "5 Points", desc: "Extended" },
    ],
    scoreUnitPlural: "Points",
  },

  lobby: {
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
    regionRestrictionTitle: "Conference Restriction",
    allRegionsAllowed: "All Teams Allowed",
    submitTeamLabel: "Submit a Basketball Team",
    teamPlaceholder: "e.g. Chicago Bulls, Miami Heat, Boston Celtics...",
    invalidTeamAlert:
      "Please select a valid basketball team from the autocomplete dropdown suggestions list.",
  },

  gameBoard: {
    findPlayerPromptPrefix: "Find any basketball player who played for ",
    guessPlaceholder: "Start typing a player's name (e.g. Michael)...",
  },

  singlePlayer: {
    easyDesc:
      "Only world-famous superstars and iconic basketball legends will be asked.",
    normalDesc:
      "Well-known starters and notable basketball players will be asked.",
    hardDesc:
      "Lesser-known rotation players requiring deep basketball trivia knowledge will be asked.",
    questionPrompt: "Find the common player who has played for both teams!",
  },

  careerPuzzle: {
    guessHeader: "GUESS THE MISSING TEAM FOR:",
    hiddenNodeLabel: "❓ Which Team?",
    rule1:
      "You are shown a professional basketball player's chronological career path timeline.",
    rule2Prefix: "One of the teams in this timeline is hidden under the ",
    rule2Highlight: "❓ Which Team?",
    rule2Suffix: " node.",
    rule3:
      "Look at the player's info card, analyze their career path conferences, and select the correct option to build your streak and earn XP!",
  },

  daily: {
    shareCanvasTitle: "🏀 CROSSTEAM CLASH DAILY",
    shareTweetPrefix: "🏀 CrossTeam Clash Daily",
    shareUrlPath: "/daily?sport=basketball",
    teamALabel: "TEAM A",
    teamBLabel: "TEAM B",
    questionPrompt: "Which player has played for both teams?",
  },

  onboarding: {
    step1Before: "You'll see ",
    step1Bold: "two basketball teams",
    step1After: " on screen — from across eras and conferences.",
    step2Before: "Pick the ",
    step2Bold: "player who played for BOTH teams",
    step2After: " from the multiple choice options.",
  },

  auth: {
    guestNamePlaceholder: "e.g. Guard_99...",
    guestAdjectives: [
      "Guard",
      "Forward",
      "Center",
      "Rookie",
      "Captain",
      "Coach",
      "Playmaker",
      "SixthMan",
      "Shooter",
      "Rebounder",
      "Legend",
      "Champ",
      "Sniper",
      "Scout",
    ],
  },
};

export default basketball;
