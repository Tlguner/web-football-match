import React, { useState, useEffect } from "react";
import { Trophy, ArrowLeft, Crown, Medal, Loader2, RefreshCw, AlertCircle } from "lucide-react";
import { withSport } from "../config/sport";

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

// Helper: Dynamic gradient generation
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

export default function LeaderboardScreen({ onBack }) {
  const [activeTab, setActiveTab] = useState("ranked"); // 'ranked' or 'singleplayer'
  const [rankings, setRankings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchLeaderboard = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(withSport(`/api/auth/leaderboard?type=${activeTab}`));
      if (!response.ok) {
        throw new Error("Failed to load leaderboard.");
      }
      const data = await response.json();
      setRankings(data);
    } catch (err) {
      setError(err.message || "An error occurred.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaderboard();
  }, [activeTab]);

  return (
    <div className="flex-1 w-full max-w-4xl mx-auto flex flex-col justify-center py-6 px-4 md:px-8 relative z-20 animate-scale-in">
      {/* Back button */}
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-400 hover:text-emerald-500 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Main Menu
        </button>
        <button
          onClick={fetchLeaderboard}
          disabled={loading}
          className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-400 hover:text-emerald-500 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {/* Main Table Panel */}
      <div className="glass-panel p-6 md:p-8 rounded-3xl border border-brand-border/40 shadow-2xl relative overflow-hidden flex flex-col gap-6">
        <div className="absolute top-0 right-0 w-36 h-36 bg-brand-primary/5 rounded-full blur-3xl" />
        
        {/* Header */}
        <div className="text-center flex flex-col items-center gap-1 border-b border-brand-border/20 pb-4">
          <div className="bg-brand-accent/20 p-3.5 rounded-2xl text-brand-accent shadow-[0_0_20px_rgba(234,179,8,0.15)] animate-pulse">
            <Trophy className="w-8 h-8 fill-brand-accent/10" />
          </div>
          <h2 className="text-2xl font-black tracking-wide text-brand-light uppercase mt-2">
            ARENA LEADERBOARD
          </h2>
          <p className="text-brand-textMuted/80 text-xs font-semibold uppercase tracking-wider">
            {activeTab === "ranked" ? "Top 10 Players by Ranked MMR" : "Top 10 Players by Singleplayer High Score"}
          </p>
        </div>

        {/* Dynamic Tab Switcher */}
        <div className="flex gap-2 p-1.5 bg-brand-dark/85 rounded-2xl border border-brand-border/30 w-full sm:w-max mx-auto relative z-10">
          <button
            onClick={() => setActiveTab("ranked")}
            className={`flex-1 sm:flex-initial px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-300 cursor-pointer ${
              activeTab === "ranked"
                ? "bg-brand-primary text-white shadow-lg shadow-brand-primary/20"
                : "text-brand-textMuted hover:text-brand-light"
            }`}
          >
            Ranked (MMR)
          </button>
          <button
            onClick={() => setActiveTab("singleplayer")}
            className={`flex-1 sm:flex-initial px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-300 cursor-pointer ${
              activeTab === "singleplayer"
                ? "bg-brand-primary text-white shadow-lg shadow-brand-primary/20"
                : "text-brand-textMuted hover:text-brand-light"
            }`}
          >
            Singleplayer Highs
          </button>
        </div>

        {/* Alerts */}
        {error && (
          <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-350 rounded-2xl text-xs font-bold flex items-start gap-2 animate-scale-in">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{error}</p>
          </div>
        )}

        {/* Table Content */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="w-10 h-10 animate-spin text-brand-primary" />
            <p className="text-xs text-brand-textMuted font-bold uppercase tracking-wider">Loading Leaderboard...</p>
          </div>
        ) : rankings.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center gap-2">
            <span className="text-3xl">👥</span>
            <p className="text-sm font-extrabold text-brand-light">No Registered Players Yet</p>
            <p className="text-xs text-brand-textMuted">
              {activeTab === "ranked" 
                ? "Sign up and win ranked matches to claim the leaderboard first!"
                : "Play singleplayer mode and achieve a high score to claim this leaderboard!"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-brand-border/20 pb-2 text-[10px] text-brand-textMuted uppercase font-extrabold tracking-wider">
                  <th className="py-3 px-2 text-center w-14">Rank</th>
                  <th className="py-3 px-3">Player</th>
                  {activeTab === "ranked" ? (
                    <>
                      <th className="py-3 px-3 text-center">MMR Rating</th>
                      <th className="py-3 px-3 text-center">Tier</th>
                      <th className="py-3 px-3 text-center">Matches (W/L)</th>
                      <th className="py-3 px-3 text-center w-24">Win %</th>
                    </>
                  ) : (
                    <>
                      <th className="py-3 px-3 text-center">High Score</th>
                      <th className="py-3 px-3 text-center">Total Wins</th>
                      <th className="py-3 px-3 text-center">Total Losses</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {rankings.map((player, index) => {
                  const rank = index + 1;
                  const totalGames = (player.wins || 0) + (player.losses || 0);
                  const winRate = totalGames > 0 ? Math.round((player.wins || 0) / totalGames * 100) : 0;

                  // Render podium medals / badges
                  let rankIndicator;
                  if (rank === 1) {
                    rankIndicator = (
                      <div className="flex justify-center text-amber-500 drop-shadow-[0_2px_8px_rgba(234,179,8,0.3)] animate-bounce-slow">
                        <Crown className="w-5.5 h-5.5 fill-amber-500/20" />
                      </div>
                    );
                  } else if (rank === 2) {
                    rankIndicator = (
                      <div className="flex justify-center text-brand-textMuted drop-shadow-[0_2px_8px_rgba(148,163,184,0.2)]">
                        <Medal className="w-5 h-5 fill-slate-400/20" />
                      </div>
                    );
                  } else if (rank === 3) {
                    rankIndicator = (
                      <div className="flex justify-center text-amber-700 drop-shadow-[0_2px_8px_rgba(180,83,9,0.3)]">
                        <Medal className="w-5 h-5 fill-amber-700/20" />
                      </div>
                    );
                  } else {
                    rankIndicator = (
                      <div className="text-center font-mono font-black text-brand-textMuted text-xs">
                        #{rank}
                      </div>
                    );
                  }

                  return (
                    <tr
                      key={player.username}
                      className={`border-b border-brand-border/10 hover:bg-brand-primary/10 transition-colors ${
                        rank <= 3 ? "font-bold text-brand-light" : "text-brand-textMuted"
                      }`}
                    >
                      <td className="py-3.5 px-2">{rankIndicator}</td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${getAvatarColor(player.username)} flex items-center justify-center font-black text-white text-xs shadow-sm shrink-0`}>
                            {getInitials(player.username)}
                          </div>
                          <span className="truncate max-w-[140px] text-sm text-brand-light">{player.username}</span>
                        </div>
                      </td>
                      {activeTab === "ranked" ? (
                        <>
                          <td className="py-3.5 px-3 text-center font-mono font-black text-brand-secondary">
                            {player.mmr}
                          </td>
                          <td className="py-3.5 px-3 text-center text-xs uppercase tracking-wide font-black text-brand-primary">
                            {player.league || "Bronze V"}
                          </td>
                          <td className="py-3.5 px-3 text-center text-xs text-brand-textMuted">
                            <div className="flex flex-col items-center">
                              <span className="font-extrabold text-brand-light">{totalGames} Matches</span>
                              <span className="text-[10px] text-brand-textMuted/80">
                                {player.wins || 0}W / {player.losses || 0}L
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono font-extrabold text-sm">
                            <div className="flex flex-col items-center">
                              <span className={winRate >= 50 ? "text-brand-primary font-black" : "text-brand-textMuted"}>
                                {winRate}%
                              </span>
                              <div className="w-12 h-1 bg-brand-dark/85 rounded-full mt-1 overflow-hidden border border-brand-border/30">
                                <div
                                  className={`h-full ${winRate >= 50 ? "bg-emerald-500" : "bg-brand-textMuted/45"}`}
                                  style={{ width: `${winRate}%` }}
                                />
                              </div>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-3.5 px-3 text-center font-mono font-black text-brand-secondary text-sm">
                            🏆 {player.singleplayer_highscore || 0} pts
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-xs text-emerald-400 font-extrabold">
                            {player.wins || 0} Wins
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-xs text-rose-450 font-extrabold">
                            {player.losses || 0} Losses
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
