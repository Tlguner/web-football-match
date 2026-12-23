import {
  getLockedSport,
  getActiveSport,
  useEnabledSports,
  switchSport,
} from "../config/sport";
import { getSportConfig } from "../config/sports/index";

export default function SportSelector({
  disabled = false,
  isGuest = false,
  guestName = "",
  className = "",
}) {
  const enabledSports = useEnabledSports();
  const locked = getLockedSport();

  // Render nothing (and zero spacing) when single sport is active or compile-time locked
  if (locked || enabledSports.length <= 1) {
    return null;
  }

  const activeSport = getActiveSport();

  return (
    <div
      role="group"
      aria-label="Select sport"
      className={`inline-flex items-center gap-1.5 bg-brand-dark/70 p-1 rounded-2xl border border-brand-border/50 shadow-inner ${className}`}
    >
      {enabledSports.map((sportKey) => {
        const cfg = getSportConfig(sportKey);
        const isSelected = activeSport === cfg.key;

        return (
          <button
            key={cfg.key}
            type="button"
            disabled={disabled}
            aria-pressed={isSelected ? "true" : "false"}
            onClick={() => switchSport(cfg.key, { isGuest, guestName })}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-brand-primary/60 ${
              disabled
                ? "opacity-50 cursor-not-allowed"
                : "cursor-pointer"
            } ${
              isSelected
                ? "bg-brand-primary text-white shadow-md shadow-brand-primary/20"
                : "text-brand-textMuted hover:text-brand-light hover:bg-white/5"
            }`}
          >
            <span aria-hidden="true">{cfg.emoji}</span>
            <span>{cfg.label}</span>
          </button>
        );
      })}
    </div>
  );
}
