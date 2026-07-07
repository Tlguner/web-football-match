import React from "react";
import {
  Shield,
  User,
  Trophy,
  UserPlus,
  ArrowLeft,
  Activity,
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

export default function ProfileDetail({
  selfName,
  user,
  isGuestSession,
  nameInput,
  setNameInput,
  isEditingName,
  setIsEditingName,
  handleSaveName,
  onBack,
  onSignUpLogin,
  onShowAnalytics,
  onDeleteAccount,
}) {
  return (
    <div className="flex-1 w-full max-w-5xl mx-auto flex flex-col justify-center py-6 px-4 md:px-8 relative z-20 animate-scale-in">
      {/* Back button */}
      <div className="mb-6">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-400 hover:text-emerald-500 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Main Menu
        </button>
      </div>

      {/* Header Area (No Outer Container) */}
      <div className="text-center flex flex-col items-center gap-1.5 pb-6 mb-4">
        <div className="animate-pulse">
          <img 
            src="/assets/logo.png" 
            alt="CrossTeam Clash Logo" 
            className="w-20 h-20 object-contain drop-shadow-[0_0_8px_rgba(16,185,129,0.3)]" 
          />
        </div>
        <h2 className="text-2xl font-black tracking-wide text-brand-light uppercase mt-2">
          PLAYER PROFILE & STATISTICS
        </h2>
        <p className="text-brand-textMuted text-xs font-semibold uppercase tracking-wider">
          Review stats, ratings, and customize your nickname
        </p>
      </div>

      {/* Grid Content (Flat Design - Direct Columns) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Identity Card */}
        <div className="glass-panel p-6 rounded-3xl border border-brand-border/40 flex flex-col gap-5 relative overflow-hidden bg-brand-dark/20 text-center justify-between min-h-[300px] shadow-lg">
          <div className="absolute top-0 right-0 w-24 h-24 bg-brand-primary/5 rounded-full blur-2xl pointer-events-none" />

          <h4 className="text-[10px] uppercase tracking-widest font-extrabold text-brand-textMuted flex items-center gap-1.5 justify-center z-10">
            <User className="w-3.5 h-3.5 text-brand-primary" /> Identity Card
          </h4>

          <div className="flex flex-col items-center gap-3 z-10">
            <div
              className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${getAvatarColor(selfName)} flex items-center justify-center font-black text-white text-2xl shadow-lg shrink-0`}
            >
              {getInitials(selfName)}
            </div>

            <div className="w-full">
              {/* Nickname Editor */}
              {isEditingName && isGuestSession ? (
                <form
                  onSubmit={handleSaveName}
                  className="flex gap-2 w-full mt-1"
                >
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="bg-brand-dark border border-brand-primary/40 text-white rounded-lg px-2.5 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-brand-primary w-full font-semibold"
                    autoFocus
                    maxLength={16}
                  />
                  <button
                    type="submit"
                    className="bg-brand-primary hover:bg-brand-primary/95 text-white text-xs px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  <p className="font-extrabold text-brand-light truncate text-lg">
                    {selfName}
                  </p>
                  {isGuestSession && (
                    <button
                      onClick={() => {
                        setNameInput(selfName);
                        setIsEditingName(true);
                      }}
                      className="text-[10px] text-brand-primary hover:text-brand-primary/90 underline font-semibold cursor-pointer shrink-0"
                    >
                      Edit
                    </button>
                  )}
                </div>
              )}
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-widest mt-1">
                {isGuestSession
                  ? "Unranked (Guest)"
                  : user?.league || "Bronze V"}
              </p>
            </div>
          </div>

          <div className="h-px bg-brand-border/20 my-1 z-10" />

          {isGuestSession ? (
            <div className="flex flex-col gap-2 z-10">
              <p className="text-[10px] text-amber-400 font-bold leading-normal text-left">
                ⚠️ Ranked MMR system is locked! Sign up to start saving
                progress.
              </p>
              <button
                onClick={onSignUpLogin}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider py-2.5 rounded-xl transition-all shadow-sm active:translate-y-[1px] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" /> Sign Up / Login
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3.5 z-10 w-full text-left">
              {/* Level & XP Progress Section */}
              <div className="flex justify-between items-center text-xs text-brand-light font-bold">
                <span>Account Level</span>
                <span className="text-amber-450 font-black">
                  Lv.{user?.level || 1}
                </span>
              </div>
              <div className="w-full bg-brand-dark/65 h-2.5 rounded-full overflow-hidden border border-brand-border/40 p-0.5 relative">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-yellow-400 rounded-full"
                  style={{
                    width: `${(user?.xp || 0) % 100}%`,
                  }}
                />
              </div>
              <div className="flex justify-between items-center text-[9px] text-brand-textMuted font-bold -mt-2">
                <span>{(user?.xp || 0) % 100}/100 XP</span>
                <span>Total: {user?.xp || 0} XP</span>
              </div>

              <div className="h-px bg-brand-border/20 my-1" />

              <div className="flex justify-between items-center text-xs text-brand-textMuted font-bold">
                <span>League Tier</span>
                <span className="text-emerald-400 font-black tracking-wide uppercase">
                  {user?.league || "Bronze V"}
                </span>
              </div>
              <div className="h-px bg-brand-border/20 my-0.5" />
              <button
                onClick={onDeleteAccount}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-widest py-3 rounded-xl transition-all shadow-md active:translate-y-[0.5px] cursor-pointer flex items-center justify-center gap-1 border-none"
              >
                Delete Account
              </button>
            </div>
          )}
        </div>

        {/* Statistics Card */}
        <div className="glass-panel p-6 rounded-3xl md:col-span-2 flex flex-col gap-5 border border-brand-border/40 bg-brand-dark/20 justify-between shadow-lg">
          <h4 className="text-[10px] uppercase tracking-widest font-extrabold text-brand-textMuted flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-brand-accent" /> Player
            Statistics
          </h4>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-brand-dark/40 border border-brand-border/40 p-4 rounded-xl text-center flex flex-col justify-center min-h-[90px]">
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider font-sans">
                Matches
              </p>
              {isGuestSession ? (
                <p
                  className="text-sm font-black text-amber-500/85 mt-2"
                  title="Guest statistics are not saved"
                >
                  Not Saved
                </p>
              ) : (
                <>
                  <p className="text-xl font-black text-brand-light mt-1">
                    {(user?.wins || 0) + (user?.losses || 0)}
                  </p>
                  <p className="text-[9px] text-brand-textMuted font-bold mt-0.5">
                    {user?.wins || 0}W / {user?.losses || 0}L
                  </p>
                </>
              )}
            </div>

            <div className="bg-brand-dark/40 border border-brand-border/40 p-4 rounded-xl text-center flex flex-col justify-center min-h-[90px]">
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider font-sans">
                Win Rate
              </p>
              {isGuestSession ? (
                <p
                  className="text-sm font-black text-amber-500/85 mt-2"
                  title="Guest statistics are not saved"
                >
                  —
                </p>
              ) : (
                <p className="text-xl font-black text-brand-light mt-1.5">
                  {(user?.wins || 0) + (user?.losses || 0) > 0
                    ? Math.round(
                        ((user?.wins || 0) /
                          ((user?.wins || 0) + (user?.losses || 0))) *
                          100,
                      ) + "%"
                    : "0%"}
                </p>
              )}
            </div>

            <div className="bg-brand-dark/40 border border-brand-border/40 p-4 rounded-xl text-center flex flex-col justify-center min-h-[90px]">
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider font-sans">
                MMR Rating
              </p>
              <p className="text-xl font-black text-brand-accent mt-1">
                {isGuestSession ? "1000" : user?.mmr || 1000}
              </p>
              {!isGuestSession && (
                <p className="text-[9px] text-brand-textMuted font-bold mt-0.5">
                  {user?.league || "Bronze V"}
                </p>
              )}
            </div>

            <div className="bg-brand-dark/40 border border-brand-border/40 p-4 rounded-xl text-center flex flex-col justify-center min-h-[90px]">
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider font-sans">
                Single High Score
              </p>
              <p className="text-xl font-black text-brand-primary mt-1.5">
                {isGuestSession ? "—" : user?.singleplayer_highscore || 0}
              </p>
            </div>
          </div>

          {!isGuestSession && user && user.is_admin === 1 && (
            <button
              onClick={onShowAnalytics}
              className="w-full bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-black uppercase tracking-wider py-3 rounded-xl transition-all shadow-md active:translate-y-[1px] cursor-pointer flex items-center justify-center gap-1.5 mt-2"
            >
              <Activity className="w-4 h-4" /> View Live Telemetry Analytics
            </button>
          )}

          {isGuestSession && (
            <p className="text-[9px] text-amber-500/80 font-bold text-left italic leading-normal">
              ℹ️ Ranked MMR ranking and statistic tracking are not active for
              guest accounts. Please sign up for free to make your progress
              permanent.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
