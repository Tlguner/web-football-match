import React, { useEffect, useState } from "react";
import { 
  ArrowLeft, 
  Activity, 
  Eye, 
  Users, 
  Gamepad2, 
  CheckCircle, 
  Clock, 
  TrendingUp, 
  Search,
  UserCheck
} from "lucide-react";

export default function AnalyticsDashboard({ onBack }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchStats() {
      try {
        setLoading(true);
        const response = await fetch("/api/analytics/stats");
        if (response.ok) {
          const data = await response.json();
          setStats(data);
        } else {
          const errData = await response.json().catch(() => ({}));
          setError(errData.message || "Failed to load analytics statistics.");
        }
      } catch (err) {
        console.error("Error loading analytics:", err);
        setError("Network error: Could not reach the analytics API.");
      } finally {
        setLoading(false);
      }
    }
    fetchStats();
  }, []);

  if (loading) {
    return (
      <div className="flex-1 w-full max-w-5xl mx-auto flex flex-col items-center justify-center py-20 px-4">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-primary mb-4"></div>
        <p className="text-brand-textMuted text-xs font-black uppercase tracking-widest animate-pulse">
          Loading Arena Telemetry...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 w-full max-w-5xl mx-auto flex flex-col items-center justify-center py-20 px-4 text-center">
        <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-6 rounded-3xl max-w-md">
          <p className="font-extrabold text-sm uppercase tracking-wider mb-2">Error Loading Dashboard</p>
          <p className="text-xs font-semibold leading-relaxed text-red-300/80">{error}</p>
          <button 
            onClick={onBack}
            className="mt-4 bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase py-2 px-4 rounded-xl transition-all cursor-pointer"
          >
            Back to Profile
          </button>
        </div>
      </div>
    );
  }

  const { summary, topPlayers, topClubs, recentEvents, dailyVisits } = stats;

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto flex flex-col py-6 px-4 md:px-8 relative z-20 animate-scale-in">
      {/* Back button */}
      <div className="mb-6">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-400 hover:text-emerald-500 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Profile Details
        </button>
      </div>

      {/* Header Area */}
      <div className="text-center flex flex-col items-center gap-1.5 pb-6 mb-4">
        <div className="bg-brand-primary/20 p-3.5 rounded-2xl text-brand-primary shadow-[0_0_20px_rgba(16,185,129,0.15)]">
          <Activity className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-black tracking-wide text-brand-light uppercase mt-2">
          REAL-TIME TELEMETRY & DASHBOARD
        </h2>
        <p className="text-brand-textMuted text-xs font-semibold uppercase tracking-wider">
          Live SQLite-backed Analytics Engine Monitoring Visitor Activity
        </p>
      </div>

      {/* Metrics Cards Grid - Row 1: Live Traffic */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-4">
        {/* Active Visitors */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 p-2 text-emerald-500/10 animate-pulse">
            <Activity className="w-10 h-10" />
          </div>
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">Active Visitors</p>
            <p className="text-xl font-black text-brand-primary mt-1">{summary.activeVisitors.toLocaleString()}</p>
          </div>
          <p className="text-[9px] text-brand-textMuted font-bold mt-1.5">Online right now</p>
        </div>

        {/* Unique Sessions */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 p-2 text-indigo-500/10">
            <Users className="w-10 h-10" />
          </div>
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">Unique Sessions</p>
            <p className="text-xl font-black text-brand-light mt-1">{summary.uniqueVisitors.toLocaleString()}</p>
          </div>
          <p className="text-[9px] text-brand-textMuted font-bold mt-1.5">Tab-level sessions</p>
        </div>

        {/* Total Page Views */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 p-2 text-teal-500/10">
            <Eye className="w-10 h-10" />
          </div>
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">Page Visits</p>
            <p className="text-xl font-black text-brand-light mt-1">{summary.totalVisits.toLocaleString()}</p>
          </div>
          <p className="text-[9px] text-brand-textMuted font-bold mt-1.5">Logged pages</p>
        </div>

        {/* Games Started */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 p-2 text-amber-500/10">
            <Gamepad2 className="w-10 h-10" />
          </div>
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">Games Initiated</p>
            <p className="text-xl font-black text-brand-light mt-1">
              {(summary.singleplayerGames + summary.multiplayerGames).toLocaleString()}
            </p>
          </div>
          <p className="text-[8px] text-brand-textMuted font-bold mt-1.5 truncate">
            {summary.singleplayerGames} SP / {summary.multiplayerGames} MP
          </p>
        </div>

        {/* Guess Accuracy */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 p-2 text-brand-primary/10">
            <CheckCircle className="w-10 h-10" />
          </div>
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">Guess Accuracy</p>
            <p className="text-xl font-black text-brand-accent mt-1">{summary.correctRatio}%</p>
          </div>
          <p className="text-[8px] text-brand-textMuted font-bold mt-1.5 truncate">
            {summary.correctGuesses} correct of {summary.totalGuesses}
          </p>
        </div>
      </div>

      {/* Metrics Cards Grid - Row 2: User Registrations */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {/* Total Registered */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 p-2 text-emerald-500/10">
            <UserCheck className="w-10 h-10" />
          </div>
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider font-sans">Total Registered</p>
            <p className="text-xl font-black text-brand-light mt-1">{summary.totalRegistered.toLocaleString()}</p>
          </div>
          <p className="text-[9px] text-brand-textMuted font-bold mt-1.5">All accounts</p>
        </div>

        {/* Registered Last 24 Hours */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider font-sans">New Registrations (24h)</p>
            <p className="text-xl font-black text-brand-primary mt-1">{summary.registrationsLastDay.toLocaleString()}</p>
          </div>
          <p className="text-[9px] text-brand-textMuted font-bold mt-1.5">Last 24 hours</p>
        </div>

        {/* Registered Last 7 Days */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider font-sans">New Registrations (7d)</p>
            <p className="text-xl font-black text-brand-light mt-1">{summary.registrationsLastWeek.toLocaleString()}</p>
          </div>
          <p className="text-[9px] text-brand-textMuted font-bold mt-1.5">Last 7 days</p>
        </div>

        {/* Registered Last 30 Days */}
        <div className="glass-panel p-4 rounded-2xl border border-brand-border/40 bg-brand-dark/20 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider font-sans">New Registrations (30d)</p>
            <p className="text-xl font-black text-brand-light mt-1">{summary.registrationsLastMonth.toLocaleString()}</p>
          </div>
          <p className="text-[9px] text-brand-textMuted font-bold mt-1.5">Last 30 days</p>
        </div>
      </div>

      {/* Main Content splits */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Popular searches & Aggregations */}
        <div className="md:col-span-1 flex flex-col gap-6">
          {/* Top Guessed Players */}
          <div className="glass-panel p-5 rounded-3xl border border-brand-border/40 bg-brand-dark/20 shadow-lg">
            <h4 className="text-[10px] uppercase tracking-widest font-extrabold text-brand-textMuted mb-3 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-brand-primary" /> Top Guessed Players
            </h4>
            {topPlayers.length === 0 ? (
              <p className="text-xs text-brand-textMuted font-semibold italic text-center py-4">
                No guess data logged yet
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {topPlayers.map((player, idx) => (
                  <div key={idx} className="flex justify-between items-center bg-brand-dark/30 border border-brand-border/20 p-2.5 rounded-xl text-xs font-semibold text-brand-light">
                    <span className="truncate max-w-[150px]">{player.name}</span>
                    <span className="text-brand-primary font-black uppercase text-[10px]">
                      {player.count} guesses
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Searched Clubs */}
          <div className="glass-panel p-5 rounded-3xl border border-brand-border/40 bg-brand-dark/20 shadow-lg">
            <h4 className="text-[10px] uppercase tracking-widest font-extrabold text-brand-textMuted mb-3 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-brand-accent" /> Active Searched Clubs
            </h4>
            {topClubs.length === 0 ? (
              <p className="text-xs text-brand-textMuted font-semibold italic text-center py-4">
                No search queries logged yet
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {topClubs.map((club, idx) => (
                  <div key={idx} className="flex justify-between items-center bg-brand-dark/30 border border-brand-border/20 p-2.5 rounded-xl text-xs font-semibold text-brand-light">
                    <span className="truncate max-w-[150px]">{club.name}</span>
                    <span className="text-brand-accent font-black uppercase text-[10px]">
                      {club.count} times
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live Activity Timeline */}
        <div className="md:col-span-2 flex flex-col">
          <div className="glass-panel p-5 rounded-3xl border border-brand-border/40 bg-brand-dark/20 shadow-lg flex-1 flex flex-col justify-between">
            <div>
              <h4 className="text-[10px] uppercase tracking-widest font-extrabold text-brand-textMuted mb-4 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-500" /> Live Telemetry Feed (Last 15 Actions)
              </h4>
              {recentEvents.length === 0 ? (
                <p className="text-xs text-brand-textMuted font-semibold italic text-center py-10">
                  No activity events registered
                </p>
              ) : (
                <div className="flex flex-col gap-2.5 max-h-[360px] overflow-y-auto pr-1">
                  {recentEvents.map((evt, idx) => {
                    let desc = "";
                    let color = "text-emerald-400 bg-emerald-500/10 border-emerald-500/20";

                    if (evt.event_type === "VISIT") {
                      desc = `Visited path ${evt.data?.path || "/"}`;
                      color = "text-teal-400 bg-teal-500/10 border-teal-500/20";
                    } else if (evt.event_type === "SINGLEPLAYER_PLAY") {
                      desc = `Started Single Player (${evt.data?.difficulty || "normal"})`;
                      color = "text-amber-400 bg-amber-500/10 border-amber-500/20";
                    } else if (evt.event_type === "MULTIPLAYER_MATCH") {
                      desc = `Matched in Multiplayer (${evt.data?.match_type || "casual"})`;
                      color = "text-indigo-400 bg-indigo-500/10 border-indigo-500/20";
                    } else if (evt.event_type === "GUESS_SUBMIT") {
                      desc = `Guessed "${evt.data?.player_name}" for ${evt.data?.team_a} × ${evt.data?.team_b} (${evt.data?.correct ? "CORRECT ✅" : "WRONG ❌"})`;
                      color = evt.data?.correct 
                        ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/20" 
                        : "text-rose-400 bg-rose-500/10 border-rose-500/20";
                    } else {
                      desc = `Action: ${evt.event_type}`;
                    }

                    const timeStr = new Date(evt.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

                    return (
                      <div key={idx} className="flex gap-3 items-start border border-brand-border/20 p-2.5 rounded-xl bg-brand-dark/20 text-[11px] leading-relaxed">
                        <span className={`px-2 py-0.5 rounded-md font-black text-[9px] uppercase tracking-wider border shrink-0 ${color}`}>
                          {evt.event_type}
                        </span>
                        <div className="flex-1 text-brand-light font-semibold">
                          <span className="text-brand-textMuted font-bold">{evt.username}</span>: {desc}
                        </div>
                        <span className="text-[10px] text-brand-textMuted font-bold shrink-0">
                          {timeStr}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="text-[10px] text-brand-textMuted font-semibold mt-4 text-center border-t border-brand-border/20 pt-3">
              Telemetry database streams asynchronously into SQLite. Press Back to exit.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
