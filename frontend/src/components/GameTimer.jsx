import { Timer } from "lucide-react";

// Shared countdown bar for Singleplayer, Career Puzzle and Daily Challenge
export default function GameTimer({ seconds, maxSeconds }) {
  const ratio = Math.max(0, Math.min(1, seconds / maxSeconds));

  let barColor = "bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.5)]";
  let textColor = "text-emerald-400 font-bold";
  if (ratio <= 0.3) {
    barColor = "bg-rose-500 shadow-[0_0_12px_rgba(239,68,68,0.5)]";
    textColor = "text-rose-500 animate-pulse font-black";
  } else if (ratio <= 0.6) {
    barColor = "bg-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.5)]";
    textColor = "text-amber-500 font-bold";
  }

  return (
    <div className="w-full flex flex-col gap-2">
      <div className="flex justify-between items-center text-xs">
        <span className="text-brand-textMuted font-bold flex items-center gap-1">
          <Timer className="w-4 h-4 text-brand-primary" /> Time
        </span>
        <span className={`font-mono text-sm tracking-wider ${textColor}`}>
          {seconds}s
        </span>
      </div>
      <div className="w-full bg-brand-dark/60 h-2 rounded-full overflow-hidden border border-brand-border/40 p-0.5">
        <div
          className={`h-full rounded-full ${barColor}`}
          style={{
            width: `${ratio * 100}%`,
            transition: seconds === maxSeconds || seconds === 0 ? "none" : "width 1s linear",
          }}
        />
      </div>
    </div>
  );
}
