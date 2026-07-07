import React, { useState, useEffect } from "react";
import {
  Trophy,
  Users,
  Lock,
  Play,
  Sparkles,
  Loader2,
  RefreshCw,
  Calendar,
  HelpCircle,
  Flame,
  Zap,
  Gamepad2,
  LockKeyhole,
  BarChart3,
  ArrowRight,
  BookOpen,
  X
} from "lucide-react";
import CustomLobbyWaiting from "../components/arena/CustomLobbyWaiting";

// Curated Daily Football Quotes
const FOOTBALL_QUOTES = [
  { text: "You have to fight to reach your dream. You have to sacrifice and work hard for it.", author: "Lionel Messi" },
  { text: "Your love makes me strong, your hate makes me unstoppable.", author: "Cristiano Ronaldo" },
  { text: "I once cried because I had no shoes to play soccer, but one day I met a man who had no feet.", author: "Zinedine Zidane" },
  { text: "To win you have to score one more goal than your opponent.", author: "Johan Cruyff" },
  { text: "I don't believe in luck. I believe in hard work.", author: "Kevin De Bruyne" },
  { text: "The more difficult the victory, the greater the happiness in winning.", author: "Pelé" },
];

// Helper: Initials calculation
const getInitials = (name) => {
  if (!name) return "?";
  const trimmed = name.trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
};

// Helper: Dynamic gradient generation based on name hash
const getAvatarColor = (name) => {
  if (!name) return "from-emerald-500 to-green-600";
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const gradients = [
    "from-emerald-500 to-teal-600",
    "from-blue-500 to-indigo-600",
    "from-violet-500 to-purple-600",
    "from-fuchsia-500 to-pink-600",
    "from-rose-500 to-red-600",
    "from-amber-500 to-orange-600",
    "from-cyan-500 to-blue-600",
  ];
  const index = Math.abs(hash) % gradients.length;
  return gradients[index];
};

export default function MainMenu({
  selfName,
  onSetName,
  isSearching,
  isSearchingRanked,
  onStartMatchmaking,
  onCancelMatchmaking,
  onStartRankedMatchmaking,
  onCancelRankedMatchmaking,
  onlineCount,
  user,
  isGuestSession,
  logoutUser,
  setScreen,
  // Custom Lobby props
  isCustomRoom,
  customRoomCode,
  customSettings,
  onCreateCustomRoom,
  onJoinCustomRoom,
  setCustomRoomCode,
  onLeaveArena,
}) {
  // Custom Lobby local states
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [customGameMode, setCustomGameMode] = useState("classic"); // 'classic' or 'survival'
  const [customRegionFilter, setCustomRegionFilter] = useState(["all"]); // Array of selected continents
  const [showAllLeagues, setShowAllLeagues] = useState(false);
  const [customDifficulty, setCustomDifficulty] = useState("all"); // 'all', 'famous', 'elite'
  const [customTimeLimit, setCustomTimeLimit] = useState(30); // 15, 30, 60
  const [customTargetScore, setCustomTargetScore] = useState(3); // 1, 3, 5
  const [customStartingHP, setCustomStartingHP] = useState(5000); // 2000, 5000, 10000
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [dailyQuote, setDailyQuote] = useState(FOOTBALL_QUOTES[0]);

  useEffect(() => {
    const randomQuote = FOOTBALL_QUOTES[Math.floor(Math.random() * FOOTBALL_QUOTES.length)];
    setDailyQuote(randomQuote);
  }, []);

  const handleCopyCode = () => {
    const code = customRoomCode;
    const performCopy = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(code)
        .then(performCopy)
        .catch(() => {
          fallbackCopy(code);
          performCopy();
        });
    } else {
      fallbackCopy(code);
      performCopy();
    }
  };

  const fallbackCopy = (code) => {
    const textArea = document.createElement("textarea");
    textArea.value = code;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand("copy");
    } catch (err) {
      console.error("Copy failed:", err);
    }
    document.body.removeChild(textArea);
  };

  // MMR Progress calculation
  const currentMMR = user?.mmr || 1000;
  const mmrFloor = Math.floor(currentMMR / 200) * 200;
  const mmrCeil = mmrFloor + 200;
  const mmrProgressPercent = Math.min(100, Math.max(0, ((currentMMR - mmrFloor) / 200) * 100));

  // Winrate calculation
  const totalGames = (user?.wins || 0) + (user?.losses || 0);
  const winRate = totalGames > 0 ? Math.round((user.wins / totalGames) * 100) : 0;

  // Singleplayer highscore
  let spHighscore = 0;
  if (isGuestSession) {
    const name = selfName || "anonymous_guest";
    const difficulties = ["easy", "medium", "hard", "famous", "elite"];
    const scores = difficulties.map(diff => {
      const val = localStorage.getItem(`crossteam_clash_singleplayer_highscore_${diff}_guest_${name}`);
      return val ? parseInt(val, 10) : 0;
    });
    const fallback = localStorage.getItem(`crossteam_clash_singleplayer_highscore_guest_${name}`);
    const fallbackVal = fallback ? parseInt(fallback, 10) : 0;
    spHighscore = Math.max(...scores, fallbackVal);
  } else {
    spHighscore = user?.singleplayer_highscore || 0;
  }

  if (isCustomRoom) {
    return (
      <CustomLobbyWaiting
        customRoomCode={customRoomCode}
        customSettings={customSettings}
        selfName={selfName}
        onLeaveArena={onLeaveArena}
        copied={copied}
        onCopyCode={handleCopyCode}
      />
    );
  }

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto flex flex-col justify-start py-8 px-4 md:px-6 relative z-20 animate-scale-in gap-8">
      
      {/* ─── HERO DASHBOARD ─────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        
        {/* Welcome & Motivational Quote */}
        <div className="lg:col-span-2 glass-panel p-6 sm:p-8 rounded-3xl flex flex-col justify-between border-brand-primary/20 bg-gradient-to-br from-brand-card/70 via-brand-dark/45 to-transparent shadow-lg relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-brand-primary/5 rounded-full blur-3xl pointer-events-none group-hover:bg-brand-primary/10 transition-colors duration-500" />
          
          <div className="flex flex-col gap-3 relative z-10">
            <div className="flex items-center gap-2">
              <span className="bg-brand-primary/15 text-brand-primary px-3 py-1 rounded-full text-xs font-black uppercase tracking-widest border border-brand-primary/20 animate-pulse">
                Live Server v1.0.5
              </span>
              {onlineCount !== undefined && user?.is_admin === 1 && (
                <span className="text-xs text-brand-accent font-extrabold uppercase tracking-wider flex items-center gap-1">
                  🟢 {onlineCount} Players Online
                </span>
              )}
            </div>
            <h1 className="text-3xl sm:text-5xl font-black text-brand-light tracking-wide leading-tight mt-1 uppercase">
              Ready to Dominate <br/>
              the <span className="text-brand-primary bg-gradient-to-r from-brand-primary to-emerald-400 bg-clip-text text-transparent">Pitch</span>, Coach?
            </h1>
            <p className="text-base text-brand-textMuted max-w-2xl font-medium leading-relaxed mt-1">
              CrossTeam Clash is the ultimate football trivia grid. Guess the players connecting teams, test your soccer knowledge in daily challenges, and rise through the competitive leagues.
            </p>
          </div>

          <div className="mt-8 border-t border-brand-border/40 pt-4 flex flex-col gap-1.5 relative z-10">
            <span className="text-[11px] uppercase tracking-widest text-brand-secondary font-black flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-brand-secondary" /> Quote of the Day
            </span>
            <p className="text-sm text-brand-light italic font-medium leading-relaxed">
              "{dailyQuote.text}"
            </p>
            <span className="text-xs text-brand-textMuted font-bold self-end mt-0.5">
              — {dailyQuote.author}
            </span>
          </div>
        </div>

        {/* Dynamic Player Dashboard Card */}
        <div className="glass-panel p-6 rounded-3xl border-brand-primary/30 flex flex-col justify-between gap-5 bg-gradient-to-b from-brand-card/90 via-brand-card/60 to-brand-dark/95 shadow-xl relative overflow-hidden group">
          
          {/* Avatar and Identity */}
          <div className="flex items-center gap-3">
            <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${getAvatarColor(selfName)} flex items-center justify-center font-black text-white text-base shadow-md group-hover:scale-105 transition-transform duration-300`}>
              {getInitials(selfName)}
            </div>
            <div className="flex flex-col text-left">
              <span className="text-base font-black text-brand-light leading-tight tracking-wide">
                {selfName}
              </span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-xs bg-brand-primary/15 text-brand-primary px-2 py-0.5 rounded-full font-black uppercase tracking-wider border border-brand-primary/20">
                  {isGuestSession ? "Guest Profile" : user?.league || "Bronze V"}
                </span>
                {!isGuestSession && (
                  <span className="text-xs bg-brand-secondary/15 text-brand-secondary px-2 py-0.5 rounded-full font-black uppercase tracking-wider border border-brand-secondary/20">
                    🏆 Ranked
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* MMR Stats & Progress */}
          {isGuestSession ? (
            <div className="bg-brand-accent/5 border border-brand-accent/20 rounded-2xl p-4 flex flex-col items-center justify-center text-center gap-2 relative">
              <LockKeyhole className="w-6 h-6 text-brand-accent animate-pulse" />
              <p className="text-sm text-brand-light font-black uppercase tracking-wider">
                Ranked Stats Locked
              </p>
              <p className="text-xs text-brand-textMuted max-w-[240px] leading-relaxed">
                Connect your account or register to save MMR, win rates, and competitive tier progress.
              </p>
              <button
                onClick={() => setScreen("AUTH")}
                className="mt-1 w-full bg-brand-accent hover:bg-brand-accent/90 text-brand-dark font-black uppercase tracking-widest text-xs py-2.5 rounded-xl transition-all cursor-pointer border-none shadow-sm"
              >
                Sign Up / Register
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex justify-between items-end text-xs font-black uppercase tracking-wider">
                <span className="text-brand-textMuted">MMR Division Progress</span>
                <span className="text-brand-secondary font-mono">{currentMMR} / {mmrCeil} MMR</span>
              </div>
              
              {/* Progress Bar */}
              <div className="w-full bg-brand-dark/85 border border-brand-border/60 h-2.5 rounded-full overflow-hidden p-[1px]">
                <div 
                  className="bg-gradient-to-r from-brand-primary to-emerald-400 h-full rounded-full transition-all duration-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"
                  style={{ width: `${mmrProgressPercent}%` }}
                />
              </div>
              
              <div className="flex justify-between text-[11px] text-brand-textMuted/65 font-bold uppercase tracking-widest">
                <span>{mmrFloor} MMR</span>
                <span>Next Tier</span>
              </div>
            </div>
          )}

          {/* Mini Table Stats */}
          <div className="grid grid-cols-3 gap-2 border-t border-brand-border/40 pt-4 text-center">
            <div className="flex flex-col">
              <span className="text-[8px] uppercase tracking-wider text-brand-textMuted font-bold">Wins</span>
              <span className="text-sm font-black text-emerald-400 font-mono mt-0.5">{isGuestSession ? "—" : (user?.wins || 0)}</span>
            </div>
            <div className="flex flex-col border-x border-brand-border/45">
              <span className="text-[8px] uppercase tracking-wider text-brand-textMuted font-bold">Win Rate</span>
              <span className="text-sm font-black text-brand-secondary font-mono mt-0.5">{isGuestSession ? "—" : `${winRate}%`}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[8px] uppercase tracking-wider text-brand-textMuted font-bold">Singleplayer Best</span>
              <span className="text-sm font-black text-brand-light font-mono mt-0.5">{spHighscore}</span>
            </div>
          </div>

          {/* Quick Leaderboard Access */}
          <button
            onClick={() => setScreen("LEADERBOARD")}
            className="w-full flex items-between justify-between bg-brand-dark/40 hover:bg-brand-primary/10 border border-brand-border/50 hover:border-brand-primary/30 rounded-xl px-3.5 py-2 text-xs font-black uppercase text-brand-textMuted hover:text-brand-primary cursor-pointer transition-all duration-200"
          >
            <span className="flex items-center gap-1.5 text-[9px] tracking-wider">
              <BarChart3 className="w-3.5 h-3.5" /> View Global Leaderboard
            </span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
          </button>
        </div>
      </div>

      {/* ─── PRACTICE & CHALLENGES ─────────────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        <h2 className="text-sm sm:text-base uppercase tracking-widest font-black text-brand-secondary flex items-center gap-1.5 px-1">
          <Gamepad2 className="w-4 h-4 text-brand-secondary fill-brand-secondary/20" /> Singleplayer & Challenges
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

          {/* Single Player (Practice) Card */}
          <div className="glass-panel p-6 rounded-3xl border-brand-primary/30 flex flex-col justify-between text-center gap-5 shadow-[0_0_20px_rgba(99,102,241,0.02)] hover:border-indigo-500/50 group relative overflow-hidden bg-gradient-to-b from-indigo-500/5 to-transparent min-h-[220px]">
            <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/5 rounded-full blur-xl pointer-events-none group-hover:bg-indigo-500/10 transition-all duration-300" />
            <div className="flex flex-col items-center gap-3">
              <div className="p-3 bg-indigo-500/15 text-indigo-400 rounded-full group-hover:scale-110 transition-transform duration-300 shadow-sm border border-indigo-500/25">
                <BookOpen className="w-6 h-6 text-indigo-400 fill-indigo-400/10" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="text-xl font-black text-brand-light uppercase tracking-wide">
                  Singleplayer
                </h3>
                <p className="text-xs sm:text-sm text-brand-textMuted leading-relaxed max-w-[260px] mx-auto font-semibold">
                  Test your overlapping grid connection speed offline. Race against yourself.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 relative z-30">
              <div className="bg-indigo-500/5 border border-indigo-500/20 rounded-xl py-1.5 px-3 flex items-center justify-center gap-1.5">
                <span className="text-xs uppercase font-black text-brand-textMuted tracking-wider">
                  Personal Highscore:
                </span>
                <span className="text-sm font-black text-indigo-400 font-mono">
                  ⚽ {spHighscore} Correct
                </span>
              </div>
              <button
                onClick={() => setScreen("SINGLEPLAYER")}
                className="w-full bg-gradient-to-r from-indigo-500 to-blue-500 hover:from-indigo-500/90 hover:to-blue-500/90 text-white rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-150 shadow-[0_4px_15px_rgba(99,102,241,0.2)] cursor-pointer border-none"
              >
                Play Singleplayer
              </button>
            </div>
          </div>

          {/* Career Puzzle Card */}
          <div className="glass-panel p-6 rounded-3xl border-brand-primary/30 flex flex-col justify-between text-center gap-5 shadow-[0_0_20px_rgba(139,92,246,0.02)] hover:border-violet-500/50 group relative overflow-hidden bg-gradient-to-b from-violet-500/5 to-transparent min-h-[220px]">
            <div className="absolute top-0 right-0 w-24 h-24 bg-violet-500/5 rounded-full blur-xl pointer-events-none group-hover:bg-violet-500/10 transition-all duration-300" />
            <div className="flex flex-col items-center gap-3">
              <div className="p-3 bg-violet-500/15 text-violet-400 rounded-full group-hover:scale-110 transition-transform duration-300 shadow-sm border border-violet-500/25">
                <HelpCircle className="w-6 h-6 text-violet-400 fill-violet-400/10" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="text-xl font-black text-brand-light uppercase tracking-wide">
                  Career Puzzle
                </h3>
                <p className="text-xs sm:text-sm text-brand-textMuted leading-relaxed max-w-[260px] mx-auto font-semibold">
                  Guess the hidden club in a footballer's chronological career path timeline.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 relative z-30">
              {(() => {
                let bestStreak = 0;
                if (!isGuestSession && user) {
                  bestStreak = user.puzzle_best_streak || 0;
                } else {
                  const name = selfName || "anonymous_guest";
                  const key = `crossteam_clash_puzzle_best_streak_guest_${name}`;
                  const saved = localStorage.getItem(key) || 0;
                  bestStreak = parseInt(saved, 10);
                }
                return (
                  <div className="bg-violet-500/5 border border-violet-500/20 rounded-xl py-1.5 px-3 flex items-center justify-center gap-1.5">
                    <span className="text-xs uppercase font-black text-brand-textMuted tracking-wider">
                      Best Streak Record:
                    </span>
                    <span className="text-sm font-black text-violet-450 font-mono">
                      🔥 {bestStreak} Puzzles
                    </span>
                  </div>
                );
              })()}
              <button
                onClick={() => setScreen("CAREER_PUZZLE")}
                className="w-full bg-gradient-to-r from-violet-500 to-purple-500 hover:from-violet-500/90 hover:to-purple-500/90 text-white rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-150 shadow-[0_4px_15px_rgba(139,92,246,0.2)] cursor-pointer border-none"
              >
                Play Puzzle
              </button>
            </div>
          </div>

          {/* Daily Challenge Card */}
          <div className="glass-panel p-6 rounded-3xl border-brand-primary/30 flex flex-col justify-between text-center gap-5 shadow-[0_0_20px_rgba(249,115,22,0.02)] hover:border-orange-500/50 group relative overflow-hidden bg-gradient-to-b from-orange-500/5 to-transparent min-h-[220px]">
            <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-full blur-xl pointer-events-none group-hover:bg-orange-500/10 transition-all duration-300" />
            <div className="flex flex-col items-center gap-3">
              <div className="p-3 bg-orange-500/15 text-orange-400 rounded-full group-hover:scale-110 transition-transform duration-300 shadow-sm border border-orange-500/25">
                <Calendar className="w-6 h-6 text-orange-400 fill-orange-400/10" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="text-xl font-black text-brand-light uppercase tracking-wide">
                  Daily Challenge
                </h3>
                <p className="text-xs sm:text-sm text-brand-textMuted leading-relaxed max-w-[260px] mx-auto font-semibold">
                  Solve the daily connection puzzle, maintain streaks, and share results.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 relative z-30">
              {(() => {
                const todayStr = new Date().toLocaleDateString("en-CA");
                const getDailyStorageKey = (dateStr) => {
                  if (isGuestSession) {
                    const name = selfName || "anonymous_guest";
                    return `crossteam_daily_challenge_${dateStr}_guest_${name}`;
                  }
                  const userId = user?.id || "anonymous_user";
                  return `crossteam_daily_challenge_${dateStr}_user_${userId}`;
                };
                const getStatsKey = () => {
                  if (isGuestSession) {
                    const name = selfName || "anonymous_guest";
                    return `crossteam_clash_daily_stats_guest_${name}`;
                  }
                  const userId = user?.id || "anonymous_user";
                  return `crossteam_clash_daily_stats_user_${userId}`;
                };

                const hasPlayed = localStorage.getItem(getDailyStorageKey(todayStr));
                const statsSaved = localStorage.getItem(getStatsKey());
                let currentStreak = 0;
                if (statsSaved) {
                  try { currentStreak = JSON.parse(statsSaved).currentStreak || 0; } catch(e){}
                }

                return (
                  <div className="bg-orange-500/5 border border-orange-500/20 rounded-xl py-1.5 px-3 flex items-center justify-center gap-1.5">
                    {hasPlayed ? (
                      <span className="text-xs uppercase font-black text-emerald-400 tracking-wider">
                        Completed Today! ✓
                      </span>
                    ) : (
                      <>
                        <span className="text-xs uppercase font-black text-brand-textMuted tracking-wider">
                          Current Streak:
                        </span>
                        <span className="text-sm font-black text-orange-400 font-mono">
                          🔥 {currentStreak} Days
                        </span>
                      </>
                    )}
                  </div>
                );
              })()}
              <button
                onClick={() => setScreen("DAILY_CHALLENGE")}
                className="w-full bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-500/90 hover:to-rose-500/90 text-brand-dark rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-150 shadow-[0_4px_15px_rgba(249,115,22,0.2)] cursor-pointer border-none"
              >
                Play Daily
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* ─── MULTIPLAYER ARENA ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        <h2 className="text-sm sm:text-base uppercase tracking-widest font-black text-brand-primary flex items-center gap-1.5 px-1">
          <Zap className="w-4 h-4 text-brand-primary fill-brand-primary/20 animate-pulse" /> Multiplayer Arena
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* Quick Match Card */}
          <div className="glass-panel p-6 rounded-3xl border-brand-primary/30 flex flex-col justify-between text-center gap-5 shadow-[0_0_20px_rgba(16,185,129,0.02)] hover:border-brand-primary/50 group relative overflow-hidden bg-gradient-to-b from-brand-primary/5 to-transparent min-h-[220px]">
            <div className="absolute top-0 right-0 w-24 h-24 bg-brand-primary/5 rounded-full blur-xl pointer-events-none group-hover:bg-brand-primary/10 transition-all duration-300" />
            <div className="flex flex-col items-center gap-3">
              <div className="p-3 bg-brand-primary/15 text-brand-primary rounded-full group-hover:scale-110 transition-transform duration-300 shadow-sm border border-brand-primary/25">
                <Play className="w-6 h-6 fill-brand-primary/20 text-brand-primary" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="text-xl font-black text-brand-light uppercase tracking-wide">
                  Quick Match
                </h3>
                <p className="text-xs sm:text-sm text-brand-textMuted leading-relaxed max-w-[260px] mx-auto font-semibold">
                  Instantly match with an online opponent in classic grid racing mode.
                </p>
              </div>
            </div>

            {isSearching ? (
              <button
                onClick={onCancelMatchmaking}
                className="w-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-200 flex items-center justify-center gap-1.5 relative z-30 cursor-pointer"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching... (Cancel)
              </button>
            ) : (
              <button
                onClick={onStartMatchmaking}
                className="w-full btn-neon-primary rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-150 shadow-[0_4px_15px_rgba(16,185,129,0.15)] relative z-30 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                Find Match
              </button>
            )}
          </div>

          {/* Ranked Match Card */}
          <div className="glass-panel p-6 rounded-3xl border-brand-primary/30 flex flex-col justify-between text-center gap-5 shadow-[0_0_20px_rgba(251,191,36,0.02)] hover:border-brand-secondary/50 group relative overflow-hidden bg-gradient-to-b from-brand-secondary/5 to-transparent min-h-[220px]">
            <div className="absolute top-0 right-0 w-24 h-24 bg-brand-secondary/5 rounded-full blur-xl pointer-events-none group-hover:bg-brand-secondary/10 transition-all duration-300" />
            
            {isGuestSession && (
              <div className="absolute inset-0 bg-brand-dark/45 backdrop-blur-[1px] pointer-events-none z-10" />
            )}

            <div className="flex flex-col items-center gap-3">
              <div className="p-3 bg-brand-secondary/15 text-brand-secondary rounded-full group-hover:scale-110 transition-transform duration-300 shadow-sm border border-brand-secondary/25">
                {isGuestSession ? (
                  <Lock className="w-6 h-6 text-brand-secondary" />
                ) : (
                  <Trophy className="w-6 h-6 fill-brand-secondary/10 text-brand-secondary" />
                )}
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="text-xl font-black text-brand-light uppercase tracking-wide">
                  Ranked Match
                </h3>
                <p className="text-xs sm:text-sm text-brand-textMuted leading-relaxed max-w-[260px] mx-auto font-semibold">
                  Compete in the leagues. Win/lose MMR points to climb the leaderboard ranking.
                </p>
              </div>
            </div>

            {isGuestSession ? (
              <button
                onClick={() => setScreen("AUTH")}
                className="w-full btn-neon-secondary rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-150 shadow-[0_4px_15px_rgba(251,191,36,0.15)] relative z-20 cursor-pointer border-none"
              >
                Register & Unlock
              </button>
            ) : isSearchingRanked ? (
              <button
                onClick={onCancelRankedMatchmaking}
                className="w-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-200 flex items-center justify-center gap-1.5 relative z-30 cursor-pointer"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching... (Cancel)
              </button>
            ) : (
              <button
                onClick={onStartRankedMatchmaking}
                className="w-full btn-neon-secondary rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-150 shadow-[0_4px_15px_rgba(251,191,36,0.15)] relative z-30 flex items-center justify-center gap-1.5 cursor-pointer border-none"
              >
                Play Ranked
              </button>
            )}
          </div>

          {/* Custom Match Card */}
          <div className="glass-panel p-6 rounded-3xl border-brand-primary/30 flex flex-col justify-between text-center gap-5 shadow-[0_0_20px_rgba(6,182,212,0.02)] hover:border-cyan-500/50 group relative overflow-hidden bg-gradient-to-b from-cyan-500/5 to-transparent min-h-[220px]">
            <div className="absolute top-0 right-0 w-24 h-24 bg-cyan-500/5 rounded-full blur-xl pointer-events-none group-hover:bg-cyan-500/10 transition-all duration-300" />
            <div className="flex flex-col items-center gap-3">
              <div className="p-3 bg-cyan-500/15 text-cyan-400 rounded-full group-hover:scale-110 transition-transform duration-300 shadow-sm border border-cyan-500/25">
                <Users className="w-6 h-6 text-cyan-400" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="text-xl font-black text-brand-light uppercase tracking-wide">
                  Custom Lobby
                </h3>
                <p className="text-xs sm:text-sm text-brand-textMuted leading-relaxed max-w-[260px] mx-auto font-semibold">
                  Create a custom room with specialized rules or region limits and invite friends.
                </p>
              </div>
            </div>

            {isCustomRoom ? (
              <div className="w-full flex flex-col gap-2 relative z-30">
                <button
                  onClick={handleCopyCode}
                  className="w-full bg-cyan-500/15 hover:bg-cyan-500/20 border border-cyan-500/30 hover:border-cyan-500/50 rounded-xl py-2 text-center text-xs font-black uppercase text-cyan-400 tracking-widest cursor-pointer transition-all duration-200"
                >
                  {copied ? "Code Copied! ✓" : `Room: ${customRoomCode}`}
                </button>
              </div>
            ) : (
              <div className="w-full grid grid-cols-2 gap-2 relative z-30">
                <button
                  onClick={() => setIsCustomModalOpen(true)}
                  className="w-full bg-cyan-500 hover:bg-cyan-600 border-none text-brand-dark rounded-xl py-3 text-xs font-black uppercase tracking-wider transition-all duration-150 cursor-pointer shadow-sm active:translate-y-[1px]"
                >
                  Create
                </button>
                <button
                  onClick={() => setIsJoinModalOpen(true)}
                  className="w-full bg-brand-dark/50 border border-brand-border/60 hover:bg-cyan-500/15 hover:border-cyan-500/40 text-brand-light font-black uppercase tracking-wider rounded-xl py-3 text-xs transition-all cursor-pointer"
                >
                  Join
                </button>
              </div>
            )}
          </div>

        </div>
      </div>

      {/* ─── SYSTEM STATUS & CONNECTIVITY ───────────────────────────────────── */}
      <div className="flex justify-end items-center text-[9px] text-brand-textMuted uppercase font-bold tracking-widest px-2 mt-4 border-t border-brand-border/20 pt-4">
        <span className="flex items-center gap-1.5 text-brand-textMuted">
          <RefreshCw className="w-3 h-3 animate-spin-slow" /> Active Matchmaking Server Connected
        </span>
      </div>

      {/* ─── MODALS (CUSTOM LOBBY LOGIC PRESERVED & ENLARGED) ──────────────── */}
      {isCustomModalOpen && (
        <div
          onClick={() => setIsCustomModalOpen(false)}
          className="fixed inset-0 z-50 overflow-y-auto bg-brand-dark/80 backdrop-blur-md flex justify-center items-start sm:items-center p-2 sm:p-6 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel relative p-5 sm:p-10 rounded-3xl border border-brand-primary/30 max-w-lg w-full flex flex-col gap-5 sm:gap-7 shadow-2xl animate-scale-in my-4 sm:my-auto"
          >
            {/* Close button */}
            <button
              onClick={() => setIsCustomModalOpen(false)}
              className="absolute top-5 right-5 p-2 text-brand-textMuted hover:text-brand-light transition-all rounded-full hover:bg-white/10 cursor-pointer z-50"
              title="Close"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="text-center pr-6">
              <h3 className="text-3xl font-black uppercase tracking-wider text-brand-secondary flex items-center justify-center gap-2">
                <Users className="w-7 h-7 text-brand-secondary" /> Setup Custom Match
              </h3>
              <p className="text-base text-brand-textMuted mt-2 font-medium">
                Choose the rules to set up the room and invite your friend
              </p>
            </div>

            {/* Game Mode Selector */}
            <div className="flex flex-col gap-3 text-left">
              <label className="text-sm sm:text-base uppercase tracking-wider font-black text-brand-secondary/90">
                1. Game Mode
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setCustomGameMode("classic")}
                  className={`p-4 rounded-xl border text-center flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    customGameMode === "classic"
                      ? "border-2 border-brand-accent bg-brand-accent/20 text-brand-accent font-black shadow-[0_0_15px_rgba(16,185,129,0.25)] scale-[1.02]"
                      : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-accent/10 hover:text-brand-light"
                  }`}
                >
                  <span className="text-lg font-black">Classic</span>
                  <span className="text-xs uppercase tracking-wider opacity-85 font-semibold">
                    First to Score Goals
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomGameMode("survival")}
                  className={`p-4 rounded-xl border text-center flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    customGameMode === "survival"
                      ? "border-2 border-brand-accent bg-brand-accent/20 text-brand-accent font-black shadow-[0_0_15px_rgba(16,185,129,0.25)] scale-[1.02]"
                      : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-accent/10 hover:text-brand-light"
                  }`}
                >
                  <span className="text-lg font-black">Health Based (Survival)</span>
                  <span className="text-xs uppercase tracking-wider opacity-85 font-semibold">
                    Survive with HP
                  </span>
                </button>
              </div>
            </div>

            {/* Region Filter Selector */}
            <div className="flex flex-col gap-3 text-left">
              <label className="text-sm sm:text-base uppercase tracking-wider font-black text-brand-secondary/90">
                2. League Restriction
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(() => {
                  const allOptions = [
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
                    
                    // Extended Mapped Leagues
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
                    { value: "Other", label: "Other Leagues", desc: "Various Countries" }
                  ];

                  const visibleOptions = showAllLeagues ? allOptions : allOptions.slice(0, 11);

                  return (
                    <>
                      {visibleOptions.map((opt) => {
                        const isActive = opt.value === "all"
                          ? customRegionFilter.includes("all") || customRegionFilter.length === 0
                          : customRegionFilter.includes(opt.value);

                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              if (opt.value === "all") {
                                setCustomRegionFilter(["all"]);
                              } else {
                                setCustomRegionFilter((prev) => {
                                  const filtered = prev.filter((v) => v !== "all");
                                  if (filtered.includes(opt.value)) {
                                    const next = filtered.filter((v) => v !== opt.value);
                                    return next.length === 0 ? ["all"] : next;
                                  } else {
                                    return [...filtered, opt.value];
                                  }
                                });
                              }
                            }}
                            className={`p-3 rounded-lg border text-left flex flex-col gap-0.5 transition-all cursor-pointer ${
                              isActive
                                ? "border-2 border-brand-accent bg-brand-accent/25 text-brand-accent font-black scale-[1.02] shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                                : "border-brand-border bg-brand-dark/65 text-brand-textMuted/70 hover:bg-brand-accent/10 hover:text-brand-light"
                            }`}
                          >
                            <span className="text-[14px] font-black truncate max-w-full leading-tight flex items-center justify-between gap-1 w-full">
                              <span className="truncate">{opt.label}</span>
                              {isActive && <span className="text-brand-accent text-sm shrink-0">✓</span>}
                            </span>
                            <span className="text-[11px] opacity-80 truncate max-w-full font-medium">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                      {showAllLeagues ? (
                        <button
                          type="button"
                          onClick={() => setShowAllLeagues(false)}
                          className="p-3 rounded-lg border border-dashed border-brand-secondary/45 bg-brand-secondary/5 text-brand-secondary hover:bg-brand-secondary/15 text-center flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer font-black text-sm"
                        >
                          <span className="text-base font-black">- Show Less</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowAllLeagues(true)}
                          className="p-3 rounded-lg border border-dashed border-brand-secondary/45 bg-brand-secondary/5 text-brand-secondary hover:bg-brand-secondary/15 text-center flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer font-black text-sm"
                        >
                          <span className="text-base font-black">+ More Leagues</span>
                          <span className="text-[10px] opacity-80 font-semibold">
                            Show remaining {allOptions.length - 11} leagues
                          </span>
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Player Difficulty Filter */}
            <div className="flex flex-col gap-3 text-left">
              <label className="text-sm sm:text-base uppercase tracking-wider font-black text-brand-secondary/90">
                3. Player Selection Pool
              </label>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { value: "all", label: "All Players", desc: "No limits" },
                  { value: "famous", label: "Famous Only", desc: "Top 300 Stars" },
                  { value: "elite", label: "Elite Only", desc: "Elite Superstars" },
                ].map((opt) => {
                  const isActive = customDifficulty === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCustomDifficulty(opt.value)}
                      className={`p-3 rounded-lg border text-center flex flex-col gap-0.5 transition-all cursor-pointer ${
                        isActive
                          ? "border-2 border-brand-accent bg-brand-accent/20 text-brand-accent font-black scale-[1.02] shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "border-brand-border bg-brand-dark/65 text-brand-textMuted/70 hover:bg-brand-accent/10 hover:text-brand-light"
                      }`}
                    >
                      <span className="text-sm font-bold flex items-center justify-center gap-0.5">
                        {opt.label}
                        {isActive && <span className="text-brand-accent text-sm">✓</span>}
                      </span>
                      <span className="text-xs opacity-80 truncate max-w-full font-medium">
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time Limit Selector */}
            <div className="flex flex-col gap-3 text-left">
              <label className="text-sm sm:text-base uppercase tracking-wider font-black text-brand-secondary/90">
                4. Round Timer Limit
              </label>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { value: 15, label: "15s", desc: "Fast Match" },
                  { value: 30, label: "30s", desc: "Standard" },
                  { value: 60, label: "60s", desc: "Relaxed" },
                ].map((opt) => {
                  const isActive = customTimeLimit === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCustomTimeLimit(opt.value)}
                      className={`p-3 rounded-lg border text-center flex flex-col gap-0.5 transition-all cursor-pointer ${
                        isActive
                          ? "border-2 border-brand-accent bg-brand-accent/20 text-brand-accent font-black scale-[1.02] shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-accent/10 hover:text-brand-light"
                      }`}
                    >
                      <span className="text-sm font-bold flex items-center justify-center gap-0.5">
                        {opt.label}
                        {isActive && <span className="text-brand-accent text-sm">✓</span>}
                      </span>
                      <span className="text-xs opacity-80 truncate max-w-full font-medium">
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Game Length Settings */}
            {customGameMode === "classic" ? (
              <div className="flex flex-col gap-3 text-left">
                <label className="text-sm sm:text-base uppercase tracking-wider font-black text-brand-secondary/90">
                  5. Target Score (Goals)
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { value: 1, label: "1 Goal", desc: "Sudden Death" },
                    { value: 3, label: "3 Goals", desc: "Standard" },
                    { value: 5, label: "5 Goals", desc: "Extended" },
                  ].map((opt) => {
                    const isActive = customTargetScore === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setCustomTargetScore(opt.value)}
                        className={`p-3 rounded-lg border text-center flex flex-col gap-0.5 transition-all cursor-pointer ${
                          isActive
                            ? "border-2 border-brand-accent bg-brand-accent/20 text-brand-accent font-black scale-[1.02] shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                            : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-accent/10 hover:text-brand-light"
                        }`}
                      >
                        <span className="text-sm font-bold flex items-center justify-center gap-0.5">
                          {opt.label}
                          {isActive && <span className="text-brand-accent text-sm">✓</span>}
                        </span>
                        <span className="text-xs opacity-80 truncate max-w-full font-medium">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 text-left">
                <label className="text-sm sm:text-base uppercase tracking-wider font-black text-brand-secondary/90">
                  5. Starting Health (HP)
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { value: 2000, label: "2000 HP", desc: "Quick Game" },
                    { value: 5000, label: "5000 HP", desc: "Standard" },
                    { value: 10000, label: "10000 HP", desc: "Hardcore Survival" },
                  ].map((opt) => {
                    const isActive = customStartingHP === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setCustomStartingHP(opt.value)}
                        className={`p-3 rounded-lg border text-center flex flex-col gap-0.5 transition-all cursor-pointer ${
                          isActive
                            ? "border-2 border-brand-accent bg-brand-accent/20 text-brand-accent font-black scale-[1.02] shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                            : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-accent/10 hover:text-brand-light"
                        }`}
                      >
                        <span className="text-sm font-bold flex items-center justify-center gap-0.5">
                          {opt.label}
                          {isActive && <span className="text-brand-accent text-sm">✓</span>}
                        </span>
                        <span className="text-xs opacity-80 truncate max-w-full font-medium">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex gap-4 mt-3">
              <button
                onClick={() => setIsCustomModalOpen(false)}
                className="flex-1 bg-brand-dark/50 hover:bg-brand-dark border-2 border-brand-border text-brand-textMuted hover:text-brand-light rounded-2xl py-4 text-base font-black uppercase tracking-wider transition-all cursor-pointer animate-scale-in"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  onCreateCustomRoom(
                    customGameMode,
                    customRegionFilter,
                    customDifficulty,
                    customStartingHP,
                    customTargetScore,
                    customTimeLimit,
                  );
                  setIsCustomModalOpen(false);
                }}
                className="flex-1 btn-neon-primary rounded-2xl py-4 text-base cursor-pointer flex items-center justify-center gap-1.5 animate-scale-in"
              >
                Create Room
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Room Join Modal */}
      {isJoinModalOpen && (
        <div
          onClick={() => {
            setIsJoinModalOpen(false);
            setJoinCodeInput("");
            setJoinError("");
          }}
          className="fixed inset-0 z-50 overflow-y-auto bg-brand-dark/80 backdrop-blur-md flex justify-center items-start sm:items-center p-2 sm:p-6 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel relative p-5 sm:p-8 rounded-3xl border border-brand-primary/30 max-w-md w-full flex flex-col gap-5 sm:gap-6 shadow-[0_0_50px_rgba(34,197,94,0.2)] animate-scale-in my-4 sm:my-auto"
          >
            {/* Close button */}
            <button
              onClick={() => {
                setIsJoinModalOpen(false);
                setJoinCodeInput("");
                setJoinError("");
              }}
              className="absolute top-5 right-5 p-2 text-brand-textMuted hover:text-brand-light transition-all rounded-full hover:bg-white/10 cursor-pointer z-50"
              title="Close"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="text-center pr-6">
              <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-wider text-brand-light flex items-center justify-center gap-2">
                🔑 Join Room
              </h3>
              <p className="text-base text-brand-textMuted mt-2.5">
                Enter the room code created by your friend
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => {
                  setJoinCodeInput(e.target.value.toUpperCase());
                  setJoinError("");
                }}
                placeholder="E.G. AB12C"
                maxLength={5}
                className="w-full bg-brand-dark/70 border-2 border-brand-border text-brand-light rounded-2xl px-4 py-4 text-center text-xl font-black tracking-widest placeholder:text-brand-textMuted/45 placeholder:tracking-normal focus:outline-none focus:border-brand-accent focus:shadow-[0_0_15px_rgba(16,185,129,0.25)] transition-all uppercase"
                autoFocus
              />
              {joinError && (
                <p className="text-[11px] text-rose-300 font-extrabold bg-rose-550/10 border border-rose-500/30 p-2 rounded-xl text-center mt-1 animate-pulse">
                  ⚠️ {joinError}
                </p>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex gap-4">
              <button
                onClick={() => {
                  setIsJoinModalOpen(false);
                  setJoinCodeInput("");
                  setJoinError("");
                }}
                className="flex-1 bg-brand-dark/50 hover:bg-brand-dark border-2 border-brand-border text-brand-textMuted hover:text-brand-light rounded-2xl py-3.5 text-sm font-black uppercase tracking-wider transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (joinCodeInput.trim().length === 5) {
                    onJoinCustomRoom(joinCodeInput.trim());
                    setIsJoinModalOpen(false);
                    setJoinCodeInput("");
                    setJoinError("");
                  } else {
                    setJoinError("Room code must be 5 characters long!");
                  }
                }}
                className="flex-1 btn-neon-primary rounded-2xl py-3.5 text-sm cursor-pointer"
              >
                Join
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
