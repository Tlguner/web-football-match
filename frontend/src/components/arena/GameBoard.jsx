import React, { useState, useEffect, useRef } from "react";
import {
  ShieldAlert,
  Timer,
  HelpCircle,
  Trophy,
  FastForward,
  Flag,
  UserCheck,
  Flame,
} from "lucide-react";
import { fuzzySearch } from "../../utils/fuzzy";

const formatMarketValue = (value) => {
  if (value === undefined || value === null || value === 0)
    return "€0 (Obscure)";
  if (value >= 1000000) {
    return `€${(value / 1000000).toFixed(1)}M`;
  } else if (value >= 1000) {
    return `€${(value / 1000).toFixed(0)}K`;
  }
  return `€${value}`;
};

export default function GameBoard({
  team1,
  team2,
  timerSeconds,
  allPlayers,
  onSubmitGuess,
  onSkipRound,
  roundResult, // null or { reason, winner, answer, playerDetails, allAnswers }
  selfSocketId,
  skipVotes,
  matchCount,
  isCustomRoom,
  customSettings,
  players = [],
}) {
  const [guessInput, setGuessInput] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [hasGuessedIncorrectly, setHasGuessedIncorrectly] = useState(false);
  const [shakeInput, setShakeInput] = useState(false);

  const autocompleteRef = useRef(null);

  // Close suggestions on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (
        autocompleteRef.current &&
        !autocompleteRef.current.contains(event.target)
      ) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Update autocomplete list
  const handleGuessChange = (e) => {
    const val = e.target.value;
    setGuessInput(val);
    setHasGuessedIncorrectly(false);

    if (val.trim()) {
      const filtered = fuzzySearch(val, allPlayers, 6);
      setSuggestions(filtered);
      setShowSuggestions(true);
      setActiveSuggestionIndex(-1);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  // Keyboard navigation
  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestionIndex((prev) =>
        prev < suggestions.length - 1 ? prev + 1 : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestionIndex((prev) =>
        prev > 0 ? prev - 1 : suggestions.length - 1,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (
        activeSuggestionIndex >= 0 &&
        activeSuggestionIndex < suggestions.length
      ) {
        selectSuggestion(suggestions[activeSuggestionIndex]);
      } else {
        handleGuessSubmit();
      }
    } else if (e.key === "Escape") {
      setShowSuggestions(false);
    }
  };

  const selectSuggestion = (player) => {
    setGuessInput(player);
    setSuggestions([]);
    setShowSuggestions(false);
  };

  const handleGuessSubmit = () => {
    const val = guessInput.trim();
    if (val) {
      onSubmitGuess(val);
      setGuessInput("");
      setShowSuggestions(false);
    }
  };

  // Pulse/color effect based on timer value
  const getTimerStyles = () => {
    if (timerSeconds <= 10)
      return "text-rose-500 border-rose-500/30 bg-rose-500/10 animate-bounce";
    if (timerSeconds <= 25)
      return "text-amber-500 border-amber-500/30 bg-amber-500/10";
    return "text-emerald-500 border-emerald-500/30 bg-emerald-500/10";
  };

  const hasSuggestions = showSuggestions && suggestions.length > 0;

  const isPanicMode = timerSeconds <= 10;

  return (
    <div
      className={`glass-panel p-8 rounded-3xl max-w-2xl w-full flex flex-col gap-8 shadow-2xl relative animate-scale-in transition-all duration-300 ease-out ${
        hasSuggestions ? "mb-32 lg:mb-12" : ""
      }`}
    >
      {/* Background radial glow */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-brand-primary/5 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-64 h-64 bg-brand-secondary/5 rounded-full blur-[100px] pointer-events-none" />

      {/* Custom Survival Mode Health Bars */}
      {isCustomRoom &&
        customSettings?.gameMode === "survival" &&
        players.length > 0 && (
          <div className="w-full flex flex-col gap-3 bg-brand-dark/30 border border-brand-border/40 p-4 rounded-2xl relative z-10 animate-fade-in">
            <div className="flex justify-between items-center text-[10px] uppercase font-black tracking-widest text-brand-textMuted">
              <span className="flex items-center gap-1.5 text-rose-400">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                HAYATTA KALMA MODU (SURVIVAL)
              </span>
              <span>Maksimum {customSettings?.startingHP || 5000} HP</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[...players]
                .sort((a, b) => {
                  if (a.id === selfSocketId) return -1;
                  if (b.id === selfSocketId) return 1;
                  return 0;
                })
                .map((player) => {
                  const isSelf = player.id === selfSocketId;
                  const hpPercent = Math.max(
                    0,
                    Math.min(
                      100,
                      (player.score / (customSettings?.startingHP || 5000)) *
                        100,
                    ),
                  );

                  let barColor =
                    "bg-gradient-to-r from-emerald-500 to-teal-400 shadow-[0_0_12px_rgba(16,185,129,0.4)]";
                  let textColor = "text-emerald-400";
                  if (hpPercent <= 20) {
                    barColor =
                      "bg-gradient-to-r from-rose-600 to-red-500 shadow-[0_0_12px_rgba(239,68,68,0.6)] animate-pulse";
                    textColor = "text-rose-400 animate-pulse";
                  } else if (hpPercent <= 50) {
                    barColor =
                      "bg-gradient-to-r from-amber-500 to-orange-400 shadow-[0_0_12px_rgba(245,158,11,0.4)]";
                    textColor = "text-amber-400";
                  }

                  return (
                    <div key={player.id} className="flex flex-col gap-1.5">
                      <div className="flex justify-between items-center text-xs">
                        <span
                          className={`font-bold truncate max-w-[120px] sm:max-w-[150px] ${isSelf ? "text-brand-primary" : "text-slate-200"}`}
                        >
                          {player.name}{" "}
                          {isSelf && (
                            <span className="text-[9px] bg-brand-primary/20 text-brand-primary px-1 py-0.2 rounded ml-1 font-bold">
                              SEN
                            </span>
                          )}
                        </span>
                        <span
                          className={`font-black tracking-wide ${textColor}`}
                        >
                          {player.score} HP
                        </span>
                      </div>
                      <div className="w-full bg-brand-dark/60 h-3 rounded-full overflow-hidden border border-brand-border/40 p-0.5">
                        <div
                          className={`h-full rounded-full transition-all duration-1000 ease-out ${barColor}`}
                          style={{ width: `${hpPercent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

      {/* Round Active Gameplay Screen */}
      {!roundResult ? (
        <div className="flex flex-col gap-8 relative z-10">
          {/* Header & Clashing Teams */}
          <div className="flex flex-col items-center gap-4 text-center">
            <span className="text-[10px] bg-brand-primary/20 text-brand-primary font-bold uppercase tracking-widest px-3 py-1 rounded-full border border-brand-primary/20 flex items-center gap-1.5 animate-pulse-slow">
              <Flame className="w-3.5 h-3.5 text-brand-primary" /> Active Race
            </span>

            <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-6 justify-center w-full mt-2 select-none">
              <div className="bg-brand-dark/50 px-6 py-4 rounded-2xl border border-brand-primary/30 text-lg sm:text-xl font-black text-white flex-1 min-w-[150px] shadow-md shadow-brand-primary/5">
                {team1}
              </div>
              <span className="font-extrabold text-sm text-brand-secondary uppercase bg-brand-secondary/10 px-3 py-2 rounded-full border border-brand-secondary/20">
                VS
              </span>
              <div className="bg-brand-dark/50 px-6 py-4 rounded-2xl border border-brand-secondary/30 text-lg sm:text-xl font-black text-white flex-1 min-w-[150px] shadow-md shadow-brand-secondary/5">
                {team2}
              </div>
            </div>

            <p className="text-brand-textMuted text-sm mt-1 max-w-md">
              Find any football player who played for{" "}
              <span className="text-white font-semibold">{team1}</span> AND{" "}
              <span className="text-white font-semibold">{team2}</span>!
            </p>

            <div className="bg-brand-primary/10 border border-brand-primary/20 px-4 py-2.5 rounded-2xl text-xs font-semibold text-brand-primary mt-3 animate-scale-in flex items-center justify-center gap-2">
              <span>
                {" "}
                There are{" "}
                <span className="text-white font-extrabold text-sm px-2 py-0.5 bg-brand-primary/30 rounded-lg">
                  {matchCount}
                </span>{" "}
                players{" "}
              </span>
            </div>
          </div>

          {/* Timer & Skip Round bar */}
          <div className="flex items-center justify-between border-t border-b border-brand-border/40 py-4">
            <div
              className={`flex items-center gap-2 border px-4 py-2 rounded-2xl font-bold text-sm transition-all duration-300 ${getTimerStyles()} ${
                timerSeconds <= 10 ? "animate-shake" : ""
              }`}
            >
              <Timer className="w-4 h-4 animate-spin-slow" />
              <span>{timerSeconds}s Remaining</span>
            </div>

            <button
              onClick={onSkipRound}
              className="flex items-center gap-1.5 text-xs text-brand-textMuted hover:text-brand-secondary hover:border-brand-secondary/40 border border-brand-border/40 bg-brand-dark/20 px-3 py-2 rounded-xl transition-all font-semibold"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>
                Skip Round{" "}
                {skipVotes && skipVotes.votes > 0
                  ? `(${skipVotes.votes}/${skipVotes.required})`
                  : ""}
              </span>
            </button>
          </div>

          {/* Active Player Search Input */}
          <div className="flex flex-col gap-3 relative" ref={autocompleteRef}>
            <label className="text-xs uppercase tracking-wider font-semibold text-brand-textMuted">
              Submit Your Guess
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={guessInput}
                  onChange={handleGuessChange}
                  onKeyDown={handleKeyDown}
                  placeholder="Start typing a player's name (e.g. Lionel)..."
                  className={`w-full bg-slate-100 border text-slate-900 rounded-xl pl-4 pr-10 py-3 text-sm focus:outline-none focus:ring-2 transition-all placeholder:text-slate-400 ${
                    isPanicMode
                      ? "border-rose-500 ring-2 ring-rose-500/30 shadow-[0_0_15px_rgba(244,63,94,0.15)] animate-shake"
                      : "border-brand-border/60 focus:ring-brand-primary/30 focus:border-brand-primary"
                  }`}
                />
                <HelpCircle className="w-4 h-4 text-brand-border/80 absolute right-3.5 top-3.5" />

                {/* Auto-Complete player dropdown - Nested inside relative input container for mobile full-width alignment */}
                {showSuggestions && suggestions.length > 0 && (
                  <ul className="absolute z-50 left-0 right-0 top-[48px] bg-brand-card border border-brand-border/80 rounded-xl shadow-2xl max-h-48 overflow-y-auto divide-y divide-brand-border/30 animate-scale-in">
                    {suggestions.map((player, idx) => (
                      <li
                        key={player}
                        onClick={() => selectSuggestion(player)}
                        className={`px-4 py-2.5 text-sm cursor-pointer transition-colors flex items-center justify-between ${
                          idx === activeSuggestionIndex
                            ? "bg-brand-secondary text-white font-semibold shadow-sm"
                            : "text-slate-800 hover:bg-slate-100"
                        }`}
                      >
                        <span>{player}</span>
                        <span className="text-[9px] font-black bg-emerald-500 text-white px-2 py-0.5 rounded uppercase">
                          Guess
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                onClick={handleGuessSubmit}
                disabled={!guessInput.trim()}
                className="btn-neon-secondary disabled:opacity-50 disabled:cursor-not-allowed rounded-xl px-5 py-3 text-sm font-black uppercase flex items-center gap-2 cursor-pointer"
              >
                Guess!
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Round Result Reveal Screen */
        <div className="flex flex-col gap-6 relative z-10 animate-scale-in">
          {/* Result Banner Title */}
          <div className="flex flex-col items-center gap-3 text-center border-b border-brand-border/40 pb-5">
            {roundResult.reason === "win" ? (
              <>
                <div className="p-3 bg-brand-accent/15 border border-brand-accent/20 rounded-2xl text-brand-accent animate-bounce">
                  <Trophy className="w-8 h-8 fill-brand-accent/10" />
                </div>
                <h2 className="text-2xl font-black text-brand-accent tracking-wide uppercase">
                  {roundResult.winner} Won the Round!
                </h2>
                <div className="bg-brand-card/60 border border-brand-border/40 px-5 py-3 rounded-2xl max-w-sm mt-1">
                  <p className="text-xs text-brand-textMuted">
                    Guessed correctly:
                  </p>
                  <p className="text-lg font-bold text-white mt-0.5">
                    {roundResult.answer}
                  </p>
                  {roundResult.playerDetails && (
                    <div className="flex flex-col gap-1 mt-2 text-[10px] text-slate-300">
                      <p className="text-brand-primary font-bold">
                        {roundResult.playerDetails.country} •{" "}
                        {roundResult.playerDetails.position}
                      </p>
                      <p>
                        Peak Market Value:{" "}
                        <span className="font-extrabold text-white">
                          {formatMarketValue(
                            roundResult.playerDetails.market_value,
                          )}
                        </span>
                      </p>
                    </div>
                  )}
                  {isCustomRoom &&
                    customSettings?.gameMode === "survival" &&
                    roundResult.damageDealt &&
                    (() => {
                      const selfPlayer = players.find(
                        (p) => p.id === selfSocketId,
                      );
                      const isSelfWinner =
                        selfPlayer && roundResult.winner === selfPlayer.name;
                      return (
                        <div
                          className={`mt-3 p-3 border rounded-xl text-center transition-all ${
                            isSelfWinner
                              ? "bg-emerald-500/10 border-emerald-500/20"
                              : "bg-rose-500/10 border-rose-500/20"
                          }`}
                        >
                          <p
                            className={`text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 ${
                              isSelfWinner
                                ? "text-emerald-400"
                                : "text-rose-400"
                            }`}
                          >
                            {isSelfWinner ? "🔥 DEALT" : "💥 TOOK"}{" "}
                            {roundResult.damageDealt} HP DAMAGE!
                          </p>
                          <p
                            className={`text-[9px] font-bold mt-0.5 ${
                              isSelfWinner
                                ? "text-emerald-300/80"
                                : "text-rose-300/80"
                            }`}
                          >
                            {isSelfWinner
                              ? `Great job! Guessed a "${roundResult.playerTier || "Standard"}" player.`
                              : `Ouch! Opponent guessed a "${roundResult.playerTier || "Standard"}" player.`}
                          </p>
                        </div>
                      );
                    })()}
                </div>
              </>
            ) : roundResult.reason === "timeout" ? (
              <>
                <div className="p-3 bg-rose-500/15 border border-rose-500/20 rounded-2xl text-rose-500">
                  <ShieldAlert className="w-8 h-8" />
                </div>
                <h2 className="text-2xl font-black text-rose-500 tracking-wide uppercase">
                  Round Ended: Time's Up!
                </h2>
                <p className="text-xs text-brand-textMuted mt-1 max-w-sm">
                  Nobody successfully entered an overlapping player within the
                  30-second time limit.
                </p>
              </>
            ) : (
              <>
                <div className="p-3 bg-brand-border/20 border border-brand-border/30 rounded-2xl text-brand-textMuted">
                  <Flag className="w-8 h-8" />
                </div>
                <h2 className="text-2xl font-black text-brand-textMuted tracking-wide uppercase">
                  Round Skipped
                </h2>
                <p className="text-xs text-brand-textMuted mt-1">
                  The round was manually skipped. Revealing answers.
                </p>
              </>
            )}
          </div>

          {/* Revealed Overlapping Players */}
          <div className="flex flex-col gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-textMuted flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-brand-primary" /> Overlapping
              Players ({roundResult.allAnswers.length})
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[220px] overflow-y-auto pr-1">
              {roundResult.allAnswers.map((player) => {
                const isWinnerAnswer =
                  roundResult.answer &&
                  player.name.toLowerCase() ===
                    roundResult.answer.toLowerCase();

                return (
                  <div
                    key={player.name}
                    className={`p-3 rounded-xl border flex flex-col gap-1 transition-all ${
                      isWinnerAnswer
                        ? "bg-brand-accent/15 border-brand-accent/40 shadow-[0_0_15px_rgba(16,185,129,0.08)]"
                        : "bg-brand-card/50 border-brand-border/40"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-brand-light truncate">
                        {player.name}
                      </span>
                      {isWinnerAnswer && (
                        <span className="bg-brand-accent text-brand-dark font-extrabold text-[8px] px-1.5 py-0.5 rounded tracking-wide uppercase">
                          Winner
                        </span>
                      )}
                    </div>
                    <div className="flex justify-between items-center text-[10px] text-brand-textMuted">
                      <span>
                        {player.country} • {player.position}
                      </span>
                      <span className="text-[9px] bg-brand-primary/10 text-brand-primary px-1.5 py-0.5 rounded font-black tracking-wide">
                        {formatMarketValue(player.market_value)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="text-center mt-3 text-xs text-brand-textMuted animate-pulse-slow">
              Next round will automatically start shortly...
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
