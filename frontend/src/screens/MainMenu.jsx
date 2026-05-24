import React, { useState, useEffect } from 'react';
import { Trophy, Shield, Users, Lock, Play, Sparkles, Loader2, RefreshCw } from 'lucide-react';

export default function MainMenu({
  selfName,
  onSetName,
  isSearching,
  onStartMatchmaking,
  onCancelMatchmaking,
  onlineCount
}) {
  const [nameInput, setNameInput] = useState(selfName);
  const [isEditingName, setIsEditingName] = useState(false);

  // Keep local name input synchronized if selfName prop updates from server
  useEffect(() => {
    setNameInput(selfName);
  }, [selfName]);

  const handleSaveName = (e) => {
    e.preventDefault();
    if (nameInput.trim()) {
      onSetName(nameInput.trim());
      setIsEditingName(false);
    }
  };

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto flex flex-col justify-center py-6 px-4 md:px-8 relative z-20 animate-scale-in">
      {/* Upper Dashboard: Profile Card & Leaderboard / Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        
        {/* Profile Card & Nickname Editor */}
        <div className="glass-panel p-6 rounded-2xl flex flex-col gap-4 border border-brand-border/40 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-brand-primary/5 rounded-full blur-2xl group-hover:bg-brand-primary/10 transition-all" />
          
          <h3 className="text-xs uppercase tracking-widest font-extrabold text-brand-textMuted flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-brand-primary" /> Player Profile
          </h3>
          
          <div className="flex items-center gap-3 mt-1">
            <div className="w-12 h-12 rounded-xl bg-brand-primary/20 border border-brand-primary/30 flex items-center justify-center font-black text-brand-primary text-xl">
              {selfName.charAt(0).toUpperCase()}
            </div>
            
            <div className="flex-1 min-w-0">
              {isEditingName ? (
                <form onSubmit={handleSaveName} className="flex gap-2">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="bg-brand-dark border border-brand-primary/40 text-white rounded-lg px-2.5 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-brand-primary w-full"
                    autoFocus
                    maxLength={16}
                  />
                  <button type="submit" className="bg-brand-primary hover:bg-brand-primary/95 text-white text-xs px-2.5 py-1 rounded-lg font-semibold">
                    Save
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <p className="font-extrabold text-brand-light truncate">{selfName}</p>
                  <button
                    onClick={() => {
                      setNameInput(selfName);
                      setIsEditingName(true);
                    }}
                    className="text-[10px] text-brand-primary hover:text-brand-primary/90 underline font-semibold"
                  >
                    Edit
                  </button>
                </div>
              )}
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-widest mt-0.5">Ranked Level 1</p>
            </div>
          </div>

          <div className="h-px bg-brand-border/20 my-1" />
          
          <div className="flex justify-between items-center text-xs text-brand-textMuted">
            <span>Server Status</span>
            <span className="text-brand-accent font-semibold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-accent animate-pulse" /> Online
            </span>
          </div>
        </div>

        {/* Global Statistics Panel */}
        <div className="glass-panel p-6 rounded-2xl md:col-span-2 flex flex-col gap-4 border border-brand-border/40 relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-36 h-36 bg-brand-secondary/5 rounded-full blur-3xl" />
          
          <h3 className="text-xs uppercase tracking-widest font-extrabold text-brand-textMuted flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-brand-accent" /> Statistics & Arena Rating
          </h3>
 
          <div className="grid grid-cols-3 gap-4 mt-2">
            <div className="bg-brand-dark/40 border border-brand-border/40 p-3 rounded-xl text-center">
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">Matches</p>
              <p className="text-xl font-black text-brand-light mt-1">0</p>
            </div>
            <div className="bg-brand-dark/40 border border-brand-border/40 p-3 rounded-xl text-center">
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">Win Rate</p>
              <p className="text-xl font-black text-brand-light mt-1">0%</p>
            </div>
            <div className="bg-brand-dark/40 border border-brand-border/40 p-3 rounded-xl text-center">
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">MMR Rating</p>
              <p className="text-xl font-black text-brand-accent mt-1">1000</p>
            </div>
          </div>
        </div>
      </div>

      {/* Lower Grid: Mode Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Quick Match Card (Main Action) */}
        <div className="glass-panel p-8 rounded-3xl border border-brand-primary/30 flex flex-col items-center justify-between text-center gap-6 shadow-[0_0_35px_rgba(0,255,135,0.08)] group relative overflow-hidden min-h-[280px]">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-brand-primary to-brand-secondary opacity-80" />
          
          <div className="p-4 bg-brand-primary/10 text-brand-primary rounded-full group-hover:scale-115 transition-transform duration-300 shadow-[0_0_20px_rgba(0,255,135,0.15)]">
            <Play className="w-8 h-8 fill-brand-primary/20 text-brand-primary" />
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-black tracking-wide text-brand-light uppercase">Quick Match</h2>
            <p className="text-xs text-brand-textMuted max-w-[200px] mx-auto leading-relaxed">
              Find an active arena opponent, choose custom teams, and race to guess overlapping players.
            </p>
          </div>

          {isSearching ? (
            <button
              onClick={onCancelMatchmaking}
              className="w-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 flex items-center justify-center gap-2 relative z-30 cursor-pointer"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Matchmaking... (Cancel)
            </button>
          ) : (
            <button
              onClick={onStartMatchmaking}
              className="w-full btn-neon-primary rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 shadow-[0_4px_20px_rgba(0,255,135,0.25)] active:translate-y-[1px] relative z-30 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand-accent fill-brand-accent animate-pulse" /> Play Now!
            </button>
          )}
        </div>

        {/* Ranked Match Card (Locked) */}
        <div className="glass-panel p-8 rounded-3xl border border-brand-border/40 flex flex-col items-center justify-between text-center gap-6 group relative overflow-hidden min-h-[280px] opacity-70">
          <div className="absolute inset-0 bg-brand-dark/20 backdrop-blur-[1px] pointer-events-none" />
          
          <div className="p-4 bg-brand-border/40 text-brand-textMuted rounded-full relative">
            <Lock className="w-8 h-8 text-brand-textMuted" />
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-black tracking-wide text-brand-textMuted uppercase flex items-center justify-center gap-2">
              Ranked Match
            </h2>
            <p className="text-xs text-brand-textMuted max-w-[200px] mx-auto leading-relaxed">
              Climb the Diamond League leaderboard! Gain MMR for victories, lose rating for defeats.
            </p>
          </div>

          <div className="w-full bg-brand-dark/60 text-brand-textMuted border border-brand-border/40 rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest pointer-events-none flex items-center justify-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> Coming Soon
          </div>
        </div>

        {/* Solo Training / Practice (Locked) */}
        <div className="glass-panel p-8 rounded-3xl border border-brand-border/40 flex flex-col items-center justify-between text-center gap-6 group relative overflow-hidden min-h-[280px] opacity-70">
          <div className="absolute inset-0 bg-brand-dark/20 backdrop-blur-[1px] pointer-events-none" />
          
          <div className="p-4 bg-brand-border/40 text-brand-textMuted rounded-full">
            <Users className="w-8 h-8 text-brand-textMuted" />
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-black tracking-wide text-brand-textMuted uppercase">Practice AI</h2>
            <p className="text-xs text-brand-textMuted max-w-[200px] mx-auto leading-relaxed">
              Test your knowledge against automated bot levels with varying difficulties (Easy, Hard, Legend).
            </p>
          </div>

          <div className="w-full bg-brand-dark/60 text-brand-textMuted border border-brand-border/40 rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest pointer-events-none flex items-center justify-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> Coming Soon
          </div>
        </div>

      </div>

      {/* Online Players Counter & Quick News */}
      <div className="mt-8 flex justify-between items-center text-[10px] text-brand-textMuted uppercase font-bold tracking-widest px-1">
        <span>© 2026 CrossTeam Clash Beta</span>
        <span className="flex items-center gap-1.5 text-brand-textMuted">
          <RefreshCw className="w-3 h-3 animate-spin-slow" /> Active matchmaking server connected
        </span>
      </div>
    </div>
  );
}
