import React, { useState } from "react";
import { Users, Loader2 } from "lucide-react";
import { getActiveSportConfig } from "../../config/sport";

export default function CustomLobbyWaiting({
  customRoomCode,
  customSettings,
  selfName,
  onLeaveArena,
  copied,
  onCopyCode,
}) {
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const sportCfg = getActiveSportConfig();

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

  // Helper: Dynamic avatar color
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

  return (
    <div className="flex-1 w-full max-w-xl mx-auto flex flex-col justify-center items-center py-6 sm:py-12 px-4 relative z-20 animate-scale-in">
      <div className="glass-panel p-6 sm:p-10 rounded-3xl border border-cyan-500/30 w-full flex flex-col gap-6 sm:gap-8 shadow-[0_0_50px_rgba(6,182,212,0.15)] bg-gradient-to-b from-cyan-500/5 via-brand-card/90 to-brand-dark relative overflow-hidden">
        {/* Glowing neon bg effect */}
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none animate-pulse" />
        
        <div className="text-center flex flex-col items-center gap-3">
          <div className="p-4 bg-cyan-500/15 text-cyan-400 rounded-full animate-bounce-slow shadow-sm border border-cyan-500/25">
            <Users className="w-8 h-8" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-brand-light tracking-wide uppercase">
            Custom Match Lobby
          </h2>
          <p className="text-[10px] sm:text-xs text-brand-textMuted uppercase tracking-widest font-extrabold">
            Lobby is open & waiting for a challenger
          </p>
        </div>

        {/* Room Code Card */}
        <div className="bg-brand-dark/60 border border-brand-border/60 rounded-2xl p-5 flex flex-col items-center justify-center gap-3 text-center shadow-inner">
          <span className="text-[10px] sm:text-xs text-brand-textMuted font-black uppercase tracking-widest">
            Share this Room Code with your friend
          </span>
          <div className="flex items-center gap-3">
            <span className="text-3xl sm:text-4xl font-black tracking-widest text-cyan-400 font-mono drop-shadow-[0_0_10px_rgba(6,182,212,0.3)]">
              {customRoomCode}
            </span>
            <button
              onClick={onCopyCode}
              className="bg-cyan-500 hover:bg-cyan-600 border-none text-brand-dark px-4 py-2 text-xs font-black uppercase rounded-xl tracking-wider transition-all duration-150 cursor-pointer shadow active:translate-y-[1px]"
            >
              {copied ? "Copied! ✓" : "Copy Code"}
            </button>
          </div>
        </div>

        {/* Lobby Players List */}
        <div className="flex flex-col gap-3">
          <h3 className="text-xs sm:text-sm uppercase tracking-widest text-brand-secondary/90 font-black text-left">
            👥 Players In Lobby (1/2)
          </h3>
          <div className="flex flex-col gap-2.5">
            {/* Player 1 (Host) */}
            <div className="flex items-center justify-between bg-brand-card border border-brand-border/40 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${getAvatarColor(selfName)} flex items-center justify-center font-black text-white text-xs`}>
                  {getInitials(selfName)}
                </div>
                <span className="text-sm font-bold text-brand-light">
                  {selfName} <span className="text-xs text-brand-accent font-semibold ml-1">(Host)</span>
                </span>
              </div>
              <span className="text-[10px] bg-brand-accent/15 text-brand-accent border border-brand-accent/20 px-2 py-0.5 rounded-full font-black uppercase tracking-wider">
                Ready
              </span>
            </div>

            {/* Player 2 (Challenger) */}
            <div className="flex items-center justify-between bg-brand-dark/30 border border-dashed border-brand-border/40 rounded-xl px-4 py-4 animate-pulse">
              <div className="flex items-center gap-2.5 text-brand-textMuted/75">
                <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                <span className="text-sm font-semibold italic">
                  Waiting for opponent to connect...
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Custom Settings Info */}
        {customSettings && (
          <div className="bg-brand-dark/35 border border-brand-border/20 rounded-xl p-4 flex flex-col gap-2 text-left">
            <h4 className="text-[10px] sm:text-xs uppercase tracking-widest text-brand-textMuted font-black border-b border-brand-border/20 pb-1.5">
              ⚙️ Custom Match Settings
            </h4>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-semibold text-brand-light uppercase">
              <div>
                <span className="text-brand-textMuted">Mode: </span>
                <span className="text-brand-secondary">{customSettings.gameMode}</span>
              </div>
              <div>
                <span className="text-brand-textMuted">Difficulty: </span>
                <span className="text-cyan-400">{customSettings.difficulty}</span>
              </div>
              <div>
                <span className="text-brand-textMuted">Timer: </span>
                <span className="text-brand-secondary">{customSettings.timeLimit}s</span>
              </div>
              <div>
                <span className="text-brand-textMuted">Length: </span>
                <span className="text-cyan-400">
                  {customSettings.gameMode === "survival"
                    ? `${customSettings.startingHP} HP`
                    : `${customSettings.targetScore} ${sportCfg.menu.scoreUnitPlural}`}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Leave Button */}
        <button
          onClick={() => setShowConfirmModal(true)}
          className="w-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 hover:border-rose-500/40 rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-150 cursor-pointer shadow"
        >
          Leave Lobby & Cancel
        </button>
      </div>

      {/* Premium Close Confirmation Modal */}
      {showConfirmModal && (
        <div
          onClick={() => setShowConfirmModal(false)}
          className="fixed inset-0 z-55 flex items-center justify-center bg-brand-dark/85 backdrop-blur-md p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel relative p-6 sm:p-8 rounded-3xl border border-rose-500/40 max-w-sm w-full flex flex-col gap-5 shadow-2xl animate-scale-in text-center"
          >
            <div className="flex flex-col items-center gap-3">
              <span className="text-4xl text-rose-500 animate-pulse">🚪</span>
              <h3 className="text-xl font-black uppercase tracking-wider text-rose-500">
                Close Match Lobby?
              </h3>
              <p className="text-xs text-brand-textMuted font-semibold leading-relaxed mt-1">
                Are you sure you want to close this lobby and cancel the custom room?
                Any pending players won't be able to join.
              </p>
            </div>

            <div className="flex gap-3 mt-2">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="flex-1 bg-brand-dark/50 border border-brand-border/60 hover:bg-white/5 text-brand-light text-xs font-black uppercase tracking-wider py-3 rounded-xl transition-all cursor-pointer"
              >
                Go Back
              </button>
              <button
                onClick={() => {
                  setShowConfirmModal(false);
                  onLeaveArena();
                }}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider py-3 rounded-xl transition-all cursor-pointer border-none shadow-md"
              >
                Yes, Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
