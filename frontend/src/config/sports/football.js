/**
 * Football frontend sport configuration.
 * Preserves all existing football texts, labels, and formulas verbatim.
 */

export function footballFameBonus(item) {
  const marketValue = item?.market_value || 0;
  return Math.min(0.7, (marketValue / 100000000) * 0.7);
}

const football = {
  key: "football",
  label: "Football",
  emoji: "⚽",
  pageTitle: "CrossTeam Clash - Real-Time Football Trivia Race",
  subtitle: "Football Grid Arena",
  showMarketValue: true,
  fameBonus: footballFameBonus,

  hero: {
    headlineLine1: "Ready to Dominate",
    headlineBeforeHighlight: "the ",
    headlineHighlight: "Pitch",
    headlineAfterHighlight: ", Coach?",
    description:
      "CrossTeam Clash is the ultimate football trivia grid. Guess the players connecting teams, test your soccer knowledge in daily challenges, and rise through the competitive leagues.",
    quoteTitle: "Quote of the Day",
    quotes: [
      {
        text: "You have to fight to reach your dream. You have to sacrifice and work hard for it.",
        author: "Lionel Messi",
      },
      {
        text: "Your love makes me strong, your hate makes me unstoppable.",
        author: "Cristiano Ronaldo",
      },
      {
        text: "I once cried because I had no shoes to play soccer, but one day I met a man who had no feet.",
        author: "Zinedine Zidane",
      },
      {
        text: "To win you have to score one more goal than your opponent.",
        author: "Johan Cruyff",
      },
      {
        text: "I don't believe in luck. I believe in hard work.",
        author: "Kevin De Bruyne",
      },
      {
        text: "The more difficult the victory, the greater the happiness in winning.",
        author: "Pelé",
      },
    ],
  },

  menu: {
    spHighscoreUnit: "Correct",
    puzzleCardDesc:
      "Guess the hidden club in a footballer's chronological career path timeline.",
    classicModeSubtitle: "First to Score Goals",
    regionSectionLabel: "2. League Restriction",
    regionInitialCount: 11,
    regionMoreLabel: "+ More Leagues",
    regionMoreDesc: (remaining) => `Show remaining ${remaining} leagues`,
    regionOptions: [
      { value: "all", label: "All Leagues", desc: "No limits" },
      { value: "English Premier League", label: "Premier League", desc: "England" },
      { value: "Spanish La Liga", label: "La Liga", desc: "Spain" },
      { value: "Italian Serie A", label: "Serie A", desc: "Italy" },
      { value: "German Bundesliga", label: "Bundesliga", desc: "Germany" },
      { value: "French Ligue 1", label: "Ligue 1", desc: "France" },
      { value: "Brazilian Série A", label: "Brasileirão Série A", desc: "Brazil" },
      { value: "Portuguese Primeira Liga", label: "Liga Portugal", desc: "Portugal" },
      { value: "Turkish Süper Lig", label: "Süper Lig", desc: "Türkiye" },
      { value: "Dutch Eredivisie", label: "Eredivisie", desc: "Netherlands" },
      { value: "Major League Soccer (MLS)", label: "MLS", desc: "USA & Canada" },
      { value: "Argentine Primera División", label: "Primera Div.", desc: "Argentina" },
      { value: "Russian Premier League", label: "Premier League", desc: "Russia" },
      { value: "Polish Ekstraklasa", label: "Ekstraklasa", desc: "Poland" },
      { value: "Czech First League", label: "First League", desc: "Czech Republic" },
      { value: "Ukrainian Premier League", label: "Premier League", desc: "Ukraine" },
      { value: "Croatian Football League", label: "Football League", desc: "Croatia" },
      { value: "Romanian Liga I", label: "Liga I", desc: "Romania" },
      { value: "Colombian Categoría Primera A", label: "Categoría Primera A", desc: "Colombia" },
      { value: "Mexican Liga MX", label: "Liga MX", desc: "Mexico" },
      { value: "Austrian Bundesliga", label: "Bundesliga", desc: "Austria" },
      { value: "Belgian Pro League", label: "Pro League", desc: "Belgium" },
      { value: "Scottish Premiership", label: "Premiership", desc: "Scotland" },
      { value: "Greek Super League", label: "Super League", desc: "Greece" },
      { value: "Swiss Super League", label: "Super League", desc: "Switzerland" },
      { value: "Danish Superliga", label: "Superliga", desc: "Denmark" },
      { value: "Swedish Allsvenskan", label: "Allsvenskan", desc: "Sweden" },
      { value: "Norwegian Eliteserien", label: "Eliteserien", desc: "Norway" },
      { value: "J1 League (Japan)", label: "J1 League", desc: "Japan" },
      { value: "Other", label: "Other Leagues", desc: "Various Countries" },
    ],
    difficultyOptions: [
      { value: "all", label: "All Players", desc: "No limits" },
      { value: "famous", label: "Famous Only", desc: "Top 300 Stars" },
      { value: "elite", label: "Elite Only", desc: "Elite Superstars" },
    ],
    targetScoreSectionLabel: "5. Target Score (Goals)",
    targetScoreOptions: [
      { value: 1, label: "1 Goal", desc: "Sudden Death" },
      { value: 3, label: "3 Goals", desc: "Standard" },
      { value: 5, label: "5 Goals", desc: "Extended" },
    ],
    scoreUnitPlural: "Goals",
  },

  lobby: {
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
      europe: "Europe Top Leagues",
      asia: "Saudi Pro League",
      americas: "Major League Soccer (MLS)",
    },
    regionRestrictionTitle: "League Restriction",
    allRegionsAllowed: "All Leagues Allowed",
    submitTeamLabel: "Submit a Football Team",
    teamPlaceholder: "e.g. Manchester United, Real Madrid, Inter Milan...",
    invalidTeamAlert:
      "Please select a valid football team from the autocomplete dropdown suggestions list.",
  },

  gameBoard: {
    findPlayerPromptPrefix: "Find any football player who played for ",
    guessPlaceholder: "Start typing a player's name (e.g. Lionel)...",
  },

  singlePlayer: {
    easyDesc:
      "Only world-famous superstars and elite legendary players will be asked.",
    normalDesc:
      "Standard well-known club players and notable international figures will be asked.",
    hardDesc:
      "Lesser-known squad players requiring niche football trivia knowledge will be asked.",
    questionPrompt: "Find the common player who has played for both clubs!",
  },

  careerPuzzle: {
    guessHeader: "GUESS THE MISSING CLUB FOR:",
    hiddenNodeLabel: "❓ Which Club?",
    rule1:
      "You are shown a professional footballer's chronological transfer history timeline.",
    rule2Prefix: "One of the clubs in this timeline is hidden under the ",
    rule2Highlight: "❓ Which Club?",
    rule2Suffix: " node.",
    rule3:
      "Look at the player's info card, analyze their career path leagues, and select the correct option to build your streak and earn XP!",
  },

  daily: {
    shareCanvasTitle: "⚽ CROSSTEAM CLASH DAILY",
    shareTweetPrefix: "⚽ CrossTeam Clash Daily",
    shareUrlPath: "/daily",
    teamALabel: "CLUB A",
    teamBLabel: "CLUB B",
    questionPrompt: "Which player has played for both clubs?",
  },

  onboarding: {
    step1Before: "You'll see ",
    step1Bold: "two football clubs",
    step1After: " on screen — from the same era or transfer window.",
    step2Before: "Pick the ",
    step2Bold: "player who played for BOTH clubs",
    step2After: " from the multiple choice options.",
  },

  auth: {
    guestNamePlaceholder: "e.g. Striker_99...",
    guestAdjectives: [
      "Striker",
      "Midfielder",
      "Defender",
      "Winger",
      "Keeper",
      "Coach",
      "Maestro",
      "Captain",
      "Legend",
      "Champ",
      "Sniper",
      "Playmaker",
      "Sweeper",
      "Scout",
    ],
  },
};

export default football;
