import React, { useState, useEffect } from "react";
import {
  Trophy,
  Shield,
  Users,
  Lock,
  Play,
  Sparkles,
  Loader2,
  RefreshCw,
} from "lucide-react";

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
}) {
  // Custom Lobby local states
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [customGameMode, setCustomGameMode] = useState("classic"); // 'classic' or 'survival'
  const [customRegionFilter, setCustomRegionFilter] = useState(["all"]); // Array of selected continents e.g. ['europe', 'asia']
  const [showAllLeagues, setShowAllLeagues] = useState(false);
  const [customDifficulty, setCustomDifficulty] = useState("all"); // 'all', 'famous', 'elite'
  const [customTimeLimit, setCustomTimeLimit] = useState(30); // 15, 30, 60
  const [customTargetScore, setCustomTargetScore] = useState(3); // 1, 3, 5
  const [customStartingHP, setCustomStartingHP] = useState(5000); // 2000, 5000, 10000
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [copied, setCopied] = useState(false);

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

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto flex flex-col justify-center py-6 px-4 md:px-8 relative z-20 animate-scale-in">
      {/* Lower Grid: Mode Selection Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Single Player Card */}
        <div className="glass-panel p-8 rounded-3xl border border-brand-primary/30 flex flex-col items-center justify-between text-center gap-6 shadow-[0_0_35px_rgba(34,197,94,0.05)] group relative overflow-hidden min-h-[280px]">
          <div className="p-4 bg-brand-primary/10 text-brand-primary rounded-full group-hover:scale-115 transition-transform duration-300 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
            <Sparkles className="w-8 h-8 text-brand-primary fill-brand-primary/10 animate-pulse" />
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-black tracking-wide text-brand-light uppercase">
              Single Player
            </h2>
            <p className="text-xs text-brand-textMuted max-w-[200px] mx-auto leading-relaxed font-bold">
              Test your knowledge offline! Climb streaks, answer trivia, and
              beat your personal best.
            </p>
            {(() => {
              const localBest =
                localStorage.getItem("crossteam_singleplayer_highscore") || 0;
              const bestScore = isGuestSession
                ? localBest
                : user?.singleplayer_highscore || 0;
              return (
                <div className="mt-1 bg-brand-primary/5 border border-brand-primary/20 rounded-xl py-1 px-3 inline-block mx-auto">
                  <span className="text-[9px] uppercase font-bold text-brand-textMuted tracking-wider mr-1.5 font-sans">
                    Personal Best:
                  </span>
                  <span className="text-xs font-black text-brand-primary font-mono">
                    {bestScore}
                  </span>
                </div>
              );
            })()}
          </div>

          <button
            onClick={() => setScreen("SINGLEPLAYER")}
            className="w-full btn-neon-primary rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 shadow-[0_4px_20px_rgba(16,185,129,0.25)] active:translate-y-[1px] relative z-30 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            Play Single Player!
          </button>
        </div>

        {/* Quick Match Card (Main Action) */}
        <div className="glass-panel p-8 rounded-3xl border border-brand-primary/30 flex flex-col items-center justify-between text-center gap-6 shadow-[0_0_35px_rgba(0,255,135,0.08)] group relative overflow-hidden min-h-[280px]">
          <div className="p-4 bg-brand-primary/10 text-brand-primary rounded-full group-hover:scale-115 transition-transform duration-300 shadow-[0_0_20px_rgba(0,255,135,0.15)]">
            <Play className="w-8 h-8 fill-brand-primary/20 text-brand-primary" />
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-black tracking-wide text-brand-light uppercase">
              Quick Match
            </h2>
            <p className="text-xs text-brand-textMuted max-w-[200px] mx-auto leading-relaxed font-bold">
              Find an active arena opponent, choose custom teams, and race to
              guess overlapping players.
            </p>
          </div>

          {isSearching ? (
            <button
              onClick={onCancelMatchmaking}
              className="w-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 flex items-center justify-center gap-2 relative z-30 cursor-pointer"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching
              Match... (Cancel)
            </button>
          ) : (
            <button
              onClick={onStartMatchmaking}
              className="w-full btn-neon-primary rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 shadow-[0_4px_20px_rgba(0,255,135,0.25)] active:translate-y-[1px] relative z-30 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand-accent fill-brand-accent animate-pulse" />{" "}
              Play Now!
            </button>
          )}
        </div>

        {/* Ranked Match Card */}
        <div className="glass-panel p-8 rounded-3xl border border-brand-primary/30 flex flex-col items-center justify-between text-center gap-6 group relative overflow-hidden min-h-[280px]">
          {isGuestSession && (
            <div className="absolute inset-0 bg-brand-dark/45 backdrop-blur-[1.5px] pointer-events-none z-10" />
          )}

          {isGuestSession ? (
            <>
              <div className="p-4 bg-brand-secondary/10 text-brand-secondary rounded-full relative z-20 shadow-[0_0_20px_rgba(251,191,36,0.1)]">
                <Lock className="w-8 h-8 text-brand-secondary" />
              </div>

              <div className="flex flex-col gap-2 relative z-20">
                <h2 className="text-2xl font-black tracking-wide text-brand-secondary uppercase flex items-center justify-center gap-2">
                  Ranked Match
                </h2>
                <p className="text-xs text-brand-textMuted max-w-[200px] mx-auto leading-relaxed font-bold">
                  Climb the Diamond League! Gain or lose MMR. Guest players
                  cannot join.
                </p>
                <div className="mt-1 bg-brand-secondary/10 border border-brand-secondary/20 rounded-xl py-1 px-3 inline-block mx-auto">
                  <span className="text-[10px] uppercase font-bold text-brand-secondary/80 tracking-wider mr-1.5 font-sans">
                    Your Rating:
                  </span>
                  <span className="text-xs font-black text-brand-secondary font-mono">
                    1000 MMR
                  </span>
                </div>
              </div>

              <button
                onClick={() => setScreen("AUTH")}
                className="w-full btn-neon-primary rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 shadow-[0_4px_20px_rgba(16,185,129,0.25)] active:translate-y-[1px] relative z-20 cursor-pointer"
              >
                Register & Unlock
              </button>
            </>
          ) : (
            <>
              <div className="p-4 bg-brand-secondary/15 text-brand-secondary rounded-full relative z-20 shadow-[0_0_20px_rgba(251,191,36,0.15)] animate-pulse">
                <Trophy className="w-8 h-8 text-brand-secondary fill-brand-secondary/10" />
              </div>

              <div className="flex flex-col gap-2 relative z-20">
                <h2 className="text-2xl font-black tracking-wide text-brand-light uppercase flex items-center justify-center gap-2">
                  Ranked Match
                </h2>
                <p className="text-xs text-brand-textMuted max-w-[200px] mx-auto leading-relaxed font-bold">
                  Climb the Diamond League leaderboard! Gain MMR for victories,
                  lose rating for defeats.
                </p>
                <div className="mt-1 bg-brand-secondary/10 border border-brand-secondary/20 rounded-xl py-1 px-3 inline-block mx-auto">
                  <span className="text-[10px] uppercase font-bold text-brand-textMuted tracking-wider mr-1.5 font-sans">
                    Your Rating:
                  </span>
                  <span className="text-xs font-black text-brand-secondary font-mono">
                    {user?.mmr || 1000} MMR
                  </span>
                </div>
              </div>

              {isSearchingRanked ? (
                <button
                  onClick={onCancelRankedMatchmaking}
                  className="w-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 flex items-center justify-center gap-2 relative z-30 cursor-pointer"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching
                  Match... (Cancel)
                </button>
              ) : (
                <button
                  onClick={onStartRankedMatchmaking}
                  className="w-full btn-neon-primary rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 shadow-[0_4px_20px_rgba(16,185,129,0.25)] active:translate-y-[1px] relative z-30 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-brand-secondary fill-brand-secondary/20 animate-pulse" />{" "}
                  Play Ranked!
                </button>
              )}
            </>
          )}
        </div>

        {/* Custom Match Card */}
        <div className="glass-panel p-8 rounded-3xl border border-brand-primary/30 flex flex-col items-center justify-between text-center gap-6 shadow-[0_0_35px_rgba(16,185,129,0.05)] group relative overflow-hidden min-h-[280px]">
          <div className="p-4 bg-brand-primary/10 text-brand-primary rounded-full group-hover:scale-115 transition-transform duration-300 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
            <Users className="w-8 h-8 text-brand-primary" />
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-black tracking-wide text-brand-light uppercase">
              Custom Match
            </h2>
            <p className="text-xs text-brand-textMuted max-w-[200px] mx-auto leading-relaxed font-bold">
              Compete with your friend in survival mode based on health, or
              apply regional league restrictions!
            </p>
          </div>

          {isCustomRoom ? (
            <div className="w-full flex flex-col gap-2 relative z-30">
              <button
                onClick={handleCopyCode}
                className="w-full bg-brand-primary/10 hover:bg-brand-primary/20 border border-brand-primary/30 hover:border-brand-primary/50 rounded-xl p-2.5 text-center text-xs font-black uppercase text-brand-primary tracking-widest cursor-pointer transition-all duration-300 hover:scale-105 active:scale-95 shadow-sm hover:shadow-[0_0_15px_rgba(16,185,129,0.15)] flex items-center justify-center gap-1.5"
                title="Click to copy room code"
              >
                {copied ? (
                  <span className="text-emerald-400 animate-pulse">
                    Code Copied! ✓
                  </span>
                ) : (
                  <span>Room Code: {customRoomCode}</span>
                )}
              </button>
              <button
                onClick={handleCopyCode}
                className={`w-full rounded-xl py-2 text-[10px] font-black uppercase tracking-wider transition-all duration-300 cursor-pointer hover:scale-105 active:scale-95 shadow-sm ${
                  copied
                    ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-[0_0_12px_rgba(16,185,129,0.2)]"
                    : "bg-brand-dark/60 hover:bg-brand-dark/80 border border-brand-border text-brand-textMuted hover:text-brand-light"
                }`}
              >
                {copied ? "Copied!" : "Copy Code"}
              </button>
            </div>
          ) : (
            <div className="w-full flex flex-col gap-2 relative z-30">
              <button
                onClick={() => setIsCustomModalOpen(true)}
                className="w-full btn-neon-primary rounded-xl py-2.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-[0_4px_20px_rgba(16,185,129,0.25)]"
              >
                <Sparkles className="w-3.5 h-3.5 text-brand-secondary animate-pulse" />{" "}
                Create Room
              </button>
              <button
                onClick={() => setIsJoinModalOpen(true)}
                className="w-full bg-brand-dark/50 border border-brand-border/60 hover:bg-brand-primary/10 hover:border-brand-primary/50 text-brand-light font-black uppercase tracking-widest rounded-xl py-2 text-xs transition-all cursor-pointer"
              >
                Join Room
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Online Players Counter & Quick News */}
      <div className="mt-8 flex justify-between items-center text-[10px] text-brand-textMuted uppercase font-bold tracking-widest px-1">
        <span>© 2026 CrossTeam Clash Beta</span>
        <span className="flex items-center gap-1.5 text-brand-textMuted">
          <RefreshCw className="w-3 h-3 animate-spin-slow" /> Active matchmaking
          server connected
        </span>
      </div>
      {/* Custom Room Creation Modal */}
      {isCustomModalOpen && (
        <div
          onClick={() => setIsCustomModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-dark/80 backdrop-blur-md p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel p-6 sm:p-8 rounded-3xl border border-brand-primary/30 max-w-md w-full flex flex-col gap-5 shadow-2xl overflow-y-auto max-h-[90vh] animate-scale-in"
          >
            <div className="text-center">
              <h3 className="text-xl font-black uppercase tracking-wider text-brand-secondary flex items-center justify-center gap-1.5">
                <Users className="w-5.5 h-5.5 text-brand-secondary" /> Setup
                Custom Match
              </h3>
              <p className="text-xs text-brand-textMuted mt-1">
                Choose the rules to set up the room and invite your friend
              </p>
            </div>

            {/* Game Mode Selector */}
            <div className="flex flex-col gap-2 text-left">
              <label className="text-xs uppercase tracking-wider font-extrabold text-brand-secondary/80">
                1. Game Mode
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setCustomGameMode("classic")}
                  className={`p-3 rounded-xl border text-center flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    customGameMode === "classic"
                      ? "border-brand-primary bg-brand-primary/10 text-brand-primary font-black shadow-[0_0_15px_rgba(34,197,94,0.15)]"
                      : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-primary/10 hover:text-brand-light"
                  }`}
                >
                  <span className="text-sm">Classic</span>
                  <span className="text-[9px] uppercase tracking-wider opacity-75">
                    First to Score Goals
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomGameMode("survival")}
                  className={`p-3 rounded-xl border text-center flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    customGameMode === "survival"
                      ? "border-brand-primary bg-brand-primary/10 text-brand-primary font-black shadow-[0_0_15px_rgba(34,197,94,0.15)]"
                      : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-primary/10 hover:text-brand-light"
                  }`}
                >
                  <span className="text-sm">Health Based (Survival)</span>
                  <span className="text-[9px] uppercase tracking-wider opacity-75">
                    Survive with HP
                  </span>
                </button>
              </div>
            </div>

            {/* Region Filter Selector */}
            <div className="flex flex-col gap-2 text-left">
              <label className="text-xs uppercase tracking-wider font-extrabold text-brand-secondary/80">
                2. Continent/Region/League Restriction
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(() => {
                  const allOptions = [
                    { value: "all", label: "All Leagues", desc: "No limits" },
                    {
                      value: "English Premier League",
                      label: "Premier League",
                      desc: "England",
                    },
                    {
                      value: "Spanish La Liga",
                      label: "La Liga",
                      desc: "Spain",
                    },
                    {
                      value: "Italian Serie A",
                      label: "Serie A",
                      desc: "Italy",
                    },
                    {
                      value: "German Bundesliga",
                      label: "Bundesliga",
                      desc: "Germany",
                    },
                    {
                      value: "French Ligue 1",
                      label: "Ligue 1",
                      desc: "France",
                    },
                    {
                      value: "Dutch Eredivisie",
                      label: "Eredivisie",
                      desc: "Netherlands",
                    },
                    {
                      value: "Portuguese Primeira Liga",
                      label: "Primeira Liga",
                      desc: "Portugal",
                    },
                    {
                      value: "Turkish Süper Lig",
                      label: "Süper Lig",
                      desc: "Turkey",
                    },
                    {
                      value: "Saudi Pro League",
                      label: "Saudi Pro League",
                      desc: "Saudi Arabia",
                    },
                    {
                      value: "Major League Soccer (MLS)",
                      label: "MLS",
                      desc: "United States",
                    },
                  ];

                  const visibleOptions = showAllLeagues
                    ? allOptions
                    : allOptions.slice(0, 5);

                  return (
                    <>
                      {visibleOptions.map((opt) => {
                        const isActive =
                          opt.value === "all"
                            ? customRegionFilter.includes("all") ||
                              customRegionFilter.length === 0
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
                                  const filtered = prev.filter(
                                    (v) => v !== "all",
                                  );
                                  if (filtered.includes(opt.value)) {
                                    const next = filtered.filter(
                                      (v) => v !== opt.value,
                                    );
                                    return next.length === 0 ? ["all"] : next;
                                  } else {
                                    return [...filtered, opt.value];
                                  }
                                });
                              }
                            }}
                            className={`p-2 rounded-lg border text-left flex flex-col gap-0.5 transition-all cursor-pointer ${
                              isActive
                                ? "border-brand-primary bg-brand-primary/10 text-brand-primary font-black shadow-[0_0_12px_rgba(34,197,94,0.15)]"
                                : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-primary/10 hover:text-brand-light"
                            }`}
                          >
                            <span className="text-[11px] font-extrabold truncate max-w-full leading-tight">
                              {opt.label}
                            </span>
                            <span className="text-[9px] opacity-75 truncate max-w-full">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                      {showAllLeagues ? (
                        <button
                          type="button"
                          onClick={() => setShowAllLeagues(false)}
                          className="p-2 rounded-lg border border-dashed border-brand-secondary/40 bg-brand-secondary/5 text-brand-secondary hover:bg-brand-secondary/15 text-center flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer font-black text-xs"
                        >
                          <span>- Show Less</span>
                          <span className="text-[8px] opacity-75 font-semibold">
                            Collapse options
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowAllLeagues(true)}
                          className="p-2 rounded-lg border border-dashed border-brand-secondary/40 bg-brand-secondary/5 text-brand-secondary hover:bg-brand-secondary/15 text-center flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer font-black text-xs"
                        >
                          <span>+ More Leagues</span>
                          <span className="text-[8px] opacity-75 font-semibold">
                            Show remaining 6 leagues
                          </span>
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Player Difficulty Filter */}
            <div className="flex flex-col gap-2 text-left">
              <label className="text-xs uppercase tracking-wider font-extrabold text-brand-secondary/80">
                3. Player Selection Pool
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { value: "all", label: "All Players", desc: "No limits" },
                  {
                    value: "famous",
                    label: "Famous Only",
                    desc: "Top 300 Stars",
                  },
                  {
                    value: "elite",
                    label: "Elite Only",
                    desc: "Elite Superstars",
                  },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCustomDifficulty(opt.value)}
                    className={`p-2 rounded-lg border text-center flex flex-col gap-0.5 transition-all cursor-pointer ${
                      customDifficulty === opt.value
                        ? "border-brand-primary bg-brand-primary/10 text-brand-primary font-black shadow-[0_0_12px_rgba(34,197,94,0.15)]"
                        : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-primary/10 hover:text-brand-light"
                    }`}
                  >
                    <span className="text-xs font-bold">{opt.label}</span>
                    <span className="text-[8px] opacity-75 truncate max-w-full">
                      {opt.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Time Limit Selector */}
            <div className="flex flex-col gap-2 text-left">
              <label className="text-xs uppercase tracking-wider font-extrabold text-brand-secondary/80">
                4. Round Timer Limit
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { value: 15, label: "15s", desc: "Fast Match" },
                  { value: 30, label: "30s", desc: "Standard" },
                  { value: 60, label: "60s", desc: "Relaxed" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCustomTimeLimit(opt.value)}
                    className={`p-2 rounded-lg border text-center flex flex-col gap-0.5 transition-all cursor-pointer ${
                      customTimeLimit === opt.value
                        ? "border-brand-primary bg-brand-primary/10 text-brand-primary font-black shadow-[0_0_12px_rgba(34,197,94,0.15)]"
                        : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-primary/10 hover:text-brand-light"
                    }`}
                  >
                    <span className="text-xs font-bold">{opt.label}</span>
                    <span className="text-[8px] opacity-75 truncate max-w-full">
                      {opt.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Game Length Settings */}
            {customGameMode === "classic" ? (
              <div className="flex flex-col gap-2 text-left">
                <label className="text-xs uppercase tracking-wider font-extrabold text-brand-secondary/80">
                  5. Target Score (Goals)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 1, label: "1 Goal", desc: "Sudden Death" },
                    { value: 3, label: "3 Goals", desc: "Standard" },
                    { value: 5, label: "5 Goals", desc: "Extended" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCustomTargetScore(opt.value)}
                      className={`p-2 rounded-lg border text-center flex flex-col gap-0.5 transition-all cursor-pointer ${
                        customTargetScore === opt.value
                          ? "border-brand-primary bg-brand-primary/10 text-brand-primary font-black shadow-[0_0_12px_rgba(34,197,94,0.15)]"
                          : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-primary/10 hover:text-brand-light"
                      }`}
                    >
                      <span className="text-xs font-bold">{opt.label}</span>
                      <span className="text-[8px] opacity-75 truncate max-w-full">
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2 text-left">
                <label className="text-xs uppercase tracking-wider font-extrabold text-brand-secondary/80">
                  5. Starting Health (HP)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 2000, label: "2000 HP", desc: "Quick Game" },
                    { value: 5000, label: "5000 HP", desc: "Standard" },
                    {
                      value: 10000,
                      label: "10000 HP",
                      desc: "Hardcore Survival",
                    },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCustomStartingHP(opt.value)}
                      className={`p-2 rounded-lg border text-center flex flex-col gap-0.5 transition-all cursor-pointer ${
                        customStartingHP === opt.value
                          ? "border-brand-primary bg-brand-primary/10 text-brand-primary font-black shadow-[0_0_12px_rgba(34,197,94,0.15)]"
                          : "border-brand-border bg-brand-dark/65 text-brand-textMuted hover:bg-brand-primary/10 hover:text-brand-light"
                      }`}
                    >
                      <span className="text-xs font-bold">{opt.label}</span>
                      <span className="text-[8px] opacity-75 truncate max-w-full">
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex gap-3 mt-2">
              <button
                onClick={() => setIsCustomModalOpen(false)}
                className="flex-1 bg-brand-dark/50 hover:bg-brand-dark border border-brand-border/70 text-brand-textMuted hover:text-brand-light rounded-xl py-3 text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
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
                className="flex-1 btn-neon-primary rounded-xl py-3 text-xs cursor-pointer flex items-center justify-center gap-1.5"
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
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-dark/80 backdrop-blur-md p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel p-6 sm:p-8 rounded-3xl border border-brand-primary/30 max-w-sm w-full flex flex-col gap-5 shadow-[0_0_50px_rgba(34,197,94,0.2)] animate-scale-in"
          >
            <div className="text-center">
              <h3 className="text-xl font-black uppercase tracking-wider text-brand-light flex items-center justify-center gap-1.5">
                🔑 Join Room
              </h3>
              <p className="text-xs text-brand-textMuted mt-1">
                Enter the room code created by your friend
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="E.G. AB12C"
                maxLength={5}
                className="w-full bg-brand-dark/70 border-2 border-brand-border text-brand-light rounded-xl px-4 py-3.5 text-center text-lg font-black tracking-widest placeholder:text-brand-textMuted/45 placeholder:tracking-normal focus:outline-none focus:border-brand-primary focus:shadow-[0_0_15px_rgba(16,185,129,0.25)] transition-all uppercase"
                autoFocus
              />
            </div>

            {/* Action buttons */}
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setIsJoinModalOpen(false);
                  setJoinCodeInput("");
                }}
                className="flex-1 bg-brand-dark/50 hover:bg-brand-dark border border-brand-border/70 text-brand-textMuted hover:text-brand-light rounded-xl py-3 text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (joinCodeInput.trim().length === 5) {
                    onJoinCustomRoom(joinCodeInput.trim());
                    setIsJoinModalOpen(false);
                    setJoinCodeInput("");
                  } else {
                    alert("Room code must be 5 characters long!");
                  }
                }}
                className="flex-1 btn-neon-primary rounded-xl py-3 text-xs cursor-pointer"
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
