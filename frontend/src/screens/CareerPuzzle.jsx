import React, { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Award,
  Clock,
  Sparkles,
  CheckCircle2,
  XCircle,
  AlertCircle,
  HelpCircle,
  Flame,
  ArrowRight,
  RotateCcw,
  Star,
  X
} from "lucide-react";
import { logEvent } from "../utils/analytics";
import { playCorrect, playWrong, playTimeout, playLevelUp } from "../utils/sounds";
import { getActiveSportConfig, withSport, sportKey } from "../config/sport";

export default function CareerPuzzle({ user, isGuestSession, selfName, setUser, onBack }) {
  const sportCfg = getActiveSportConfig();
  const [gameStatus, setGameStatus] = useState("LOADING"); // 'LOADING', 'PLAYING', 'ERROR'
  const [question, setQuestion] = useState(null);
  const [timerSeconds, setTimerSeconds] = useState(30);
  const [selectedOptionId, setSelectedOptionId] = useState(null);
  const [revealMode, setRevealMode] = useState(false);
  const [roundFeedback, setRoundFeedback] = useState(null); // 'CORRECT', 'INCORRECT', 'TIMEOUT'
  const [streak, setStreak] = useState(0);
  const getPuzzleStorageKey = () => {
    const name = selfName || "anonymous_guest";
    return sportKey(`crossteam_clash_puzzle_best_streak_guest_${name}`);
  };

  const [bestStreak, setBestStreak] = useState(() => {
    if (!isGuestSession && user && user.puzzle_best_streak !== undefined) {
      return user.puzzle_best_streak;
    }
    const name = selfName || "anonymous_guest";
    const saved = localStorage.getItem(sportKey(`crossteam_clash_puzzle_best_streak_guest_${name}`));
    return saved ? parseInt(saved, 10) || 0 : 0;
  });
  const [puzzleXPResult, setPuzzleXPResult] = useState(null); // { xpAwarded, oldXP, newXP, oldLevel, newLevel, leveledUp }
  const [showHelpModal, setShowHelpModal] = useState(false);

  const timerRef = useRef(null);
  const activeRef = useRef(false);
  const isFetchingRef = useRef(false);
  const optionsRef = useRef(null);
  const autoNextTimeoutRef = useRef(null);
  const sessionIdRef = useRef(null);

  // Fetch puzzle from backend (declared before effects)
  const fetchNextQuestion = async () => {
    if (!activeRef.current || isFetchingRef.current) return;
    isFetchingRef.current = true;

    if (autoNextTimeoutRef.current) {
      clearTimeout(autoNextTimeoutRef.current);
    }

    setGameStatus("LOADING");
    setSelectedOptionId(null);
    setRevealMode(false);
    setRoundFeedback(null);
    setPuzzleXPResult(null);
    setTimerSeconds(30);

    try {
      const sessionParam = sessionIdRef.current ? `?sessionId=${encodeURIComponent(sessionIdRef.current)}` : "";
      const response = await fetch(withSport(`/api/game/puzzle/question${sessionParam}`));
      if (!activeRef.current) return;

      if (response.ok) {
        const data = await response.json();
        if (data.sessionId) sessionIdRef.current = data.sessionId;
        if (typeof data.streak === "number") setStreak(data.streak);
        setQuestion(data);
        setGameStatus("PLAYING");
      } else {
        setGameStatus("ERROR");
      }
    } catch (err) {
      console.error("Failed to load puzzle question:", err);
      if (activeRef.current) {
        setGameStatus("ERROR");
      }
    } finally {
      isFetchingRef.current = false;
    }
  };

  useEffect(() => {
    activeRef.current = true;
    fetchNextQuestion();

    return () => {
      activeRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (autoNextTimeoutRef.current) clearTimeout(autoNextTimeoutRef.current);
    };
  }, []);

  // Sync bestStreak if user data loads later
  useEffect(() => {
    if (!isGuestSession && user && user.puzzle_best_streak !== undefined) {
      setBestStreak(user.puzzle_best_streak);
    }
  }, [user, isGuestSession]);

  // Timer loop
  useEffect(() => {
    if (gameStatus !== "PLAYING" || revealMode) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          handleTimeout();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [gameStatus, revealMode, question]);

  // Handle Timeout
  const handleTimeout = async () => {
    if (!activeRef.current) return;

    try {
      const res = await fetch('/api/game/verify-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: question?.questionId,
          selectedOptionId: null
        })
      });
      if (res.status === 404) {
        sessionIdRef.current = null;
        setStreak(0);
        alert("Your puzzle session expired. Starting a fresh streak.");
        fetchNextQuestion();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setQuestion((prev) => ({ ...prev, correctAnswer: data.correctAnswer }));
      }
    } catch (err) {
      console.error("Timeout verify error:", err);
    }

    playTimeout();
    setRoundFeedback("TIMEOUT");
    setRevealMode(true);
    setStreak(0);
    logEvent("PUZZLE_TIMEOUT", { playerName: question?.playerName }, user);
  };

  // Handle Option Click
  const handleOptionClick = async (option) => {
    if (revealMode || gameStatus !== "PLAYING") return;

    setSelectedOptionId(option.id);
    setRevealMode(true);

    let isCorrect = false;
    let serverData = null;
    try {
      const res = await fetch('/api/game/verify-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: question?.questionId,
          selectedOptionId: option.id
        })
      });
      if (res.status === 404) {
        // Server restarted or session expired — reset streak cleanly to stay in sync with server
        sessionIdRef.current = null;
        setStreak(0);
        alert("Your puzzle session expired. Starting a fresh streak.");
        fetchNextQuestion();
        return;
      }
      if (res.ok) {
        serverData = await res.json();
        isCorrect = serverData.isCorrect;
        setQuestion((prev) => ({ ...prev, correctAnswer: serverData.correctAnswer }));
      }
    } catch (err) {
      console.error("Option verify error:", err);
    }

    setRoundFeedback(serverData?.timedOut ? "TIMEOUT" : (isCorrect ? "CORRECT" : "INCORRECT"));

    if (isCorrect) {
      playCorrect();
      const nextStreak = typeof serverData?.streak === 'number' ? serverData.streak : streak + 1;
      setStreak(nextStreak);

      if (isGuestSession || !user) {
        if (nextStreak > bestStreak) {
          setBestStreak(nextStreak);
          localStorage.setItem(getPuzzleStorageKey(), nextStreak.toString());
        }
      } else {
        if (typeof serverData?.bestStreak === 'number') {
          setBestStreak(serverData.bestStreak);
        } else if (nextStreak > bestStreak) {
          setBestStreak(nextStreak);
        }

        if (serverData?.xpResult) {
          if (serverData.xpResult.leveledUp) {
            playLevelUp();
          }
          setPuzzleXPResult(serverData.xpResult);
        }

        if (setUser && (serverData?.xpResult || serverData?.newRecord)) {
          setUser((prev) => {
            if (!prev) return null;
            return {
              ...prev,
              ...(serverData.xpResult ? { xp: serverData.xpResult.newXP, level: serverData.xpResult.newLevel } : {}),
              ...(serverData.newRecord ? { puzzle_best_streak: serverData.bestStreak } : {}),
            };
          });
        }
      }

      // UX Improvement: Auto-advance after 3.5 seconds on correct answers
      autoNextTimeoutRef.current = setTimeout(() => {
        if (activeRef.current) {
          fetchNextQuestion();
        }
      }, 3500);
    } else {
      playWrong();
      setStreak(0);
    }

    logEvent("PUZZLE_ANSWER", {
      playerName: question?.playerName,
      isCorrect: isCorrect,
      timeSpent: 30 - timerSeconds
    }, user);
  };

  const handlePlaceholderClick = () => {
    if (revealMode) return;
    optionsRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="flex-1 w-full max-w-4xl mx-auto flex flex-col justify-start py-6 px-4 animate-scale-in">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-textMuted hover:text-brand-light transition-colors py-2 px-3 glass-panel rounded-xl border border-brand-border/40 cursor-pointer"
        >
          <ArrowLeft className="w-4.5 h-4.5" /> Back to Menu
        </button>
        <button
          onClick={() => setShowHelpModal(true)}
          className="flex items-center gap-2 text-brand-primary bg-brand-primary/10 hover:bg-brand-primary/20 border border-brand-primary/30 rounded-xl px-4 py-1.5 text-xs font-black tracking-widest uppercase shadow-sm cursor-pointer transition-all active:scale-95"
          title="How to Play Career Puzzle"
        >
          <HelpCircle className="w-4 h-4 text-brand-primary animate-pulse" />
          <span>CAREER PUZZLE</span>
        </button>
      </div>

      {/* Stats bar (Sticky Floating Header) */}
      <div className="w-full flex justify-between items-center mb-6 px-3 py-2.5 text-xs sticky top-3 z-45 bg-brand-dark/80 backdrop-blur-md rounded-2xl border border-brand-border/25 shadow-md animate-scale-in">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1 bg-orange-500/10 border border-orange-500/20 text-orange-400 rounded-xl px-3 py-1 font-bold">
            <Flame className="w-4 h-4 fill-orange-500/20" /> Streak: {streak}
          </div>
          <div className="flex items-center gap-1 bg-brand-secondary/10 border border-brand-secondary/20 text-brand-secondary rounded-xl px-3 py-1 font-bold">
            <Award className="w-4 h-4" /> Personal Best: {bestStreak}
          </div>
        </div>

        {gameStatus === "PLAYING" && (
          <div className={`flex items-center gap-2 font-mono font-black text-sm px-3 py-1 rounded-xl border transition-colors ${
            timerSeconds <= 10 ? "text-rose-500 border-rose-500/30 animate-pulse bg-rose-500/5" : "text-brand-textMuted border-brand-border/30"
          }`}>
            <Clock className="w-4 h-4 shrink-0" /> {timerSeconds}s
          </div>
        )}
      </div>

      {gameStatus === "LOADING" && (
        <div className="flex-1 flex flex-col items-center justify-center py-20 gap-4">
          <div className="w-12 h-12 border-4 border-brand-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-black text-brand-textMuted uppercase tracking-widest">
            Generating Next Puzzle...
          </p>
        </div>
      )}

      {gameStatus === "ERROR" && (
        <div className="glass-panel p-8 rounded-3xl border border-rose-500/20 text-center flex flex-col items-center gap-4 my-10 max-w-lg mx-auto">
          <AlertCircle className="w-12 h-12 text-rose-500" />
          <h2 className="text-xl font-black text-brand-light uppercase">Failed to load question</h2>
          <p className="text-xs text-brand-textMuted leading-relaxed">
            There was a problem generating the puzzle from the database. Please ensure you have run the transfer history database import.
          </p>
          <button
            onClick={fetchNextQuestion}
            className="btn-neon-primary rounded-2xl py-3 px-6 text-xs font-black uppercase tracking-wider cursor-pointer"
          >
            Retry Generation
          </button>
        </div>
      )}

      {gameStatus === "PLAYING" && question && (
        <div className="flex flex-col gap-6 items-center">
          {/* Player info card */}
          <div className="w-full glass-panel p-6 rounded-3xl border border-brand-primary/20 bg-gradient-to-b from-brand-primary/5 to-transparent text-center flex flex-col items-center gap-1.5 relative overflow-hidden">
            <span className="text-[10px] font-black text-brand-primary tracking-widest uppercase">{sportCfg.careerPuzzle.guessHeader}</span>
            <h1 className="text-3xl font-black text-brand-light tracking-wide uppercase px-2">
              {question.playerName}
            </h1>
            <span className="text-[10px] text-brand-textMuted uppercase tracking-widest font-black">
              {[question.playerPosition, question.playerCountry].filter(Boolean).join(" | ") || "—"}
            </span>
          </div>

          {/* Timeline / Path rendering */}
          <div className="w-full glass-panel p-8 rounded-3xl border border-brand-border/40 my-2 flex flex-col gap-4 items-center">
            <span className="text-[10px] text-brand-textMuted font-black tracking-widest uppercase mb-1">CAREER PATH TIMELINE (CHRONOLOGICAL)</span>
            
            <div className="w-full flex flex-wrap items-center justify-center gap-y-4 gap-x-2">
              {(question.path || []).map((club, idx) => {
                if (!club) return null;
                const isHidden = typeof club === "object" ? club.name === "?" : club === "?";
                const clubName = typeof club === "object" ? club.name : club;
                const clubLeague = typeof club === "object" ? club.league : null;
                const showArrow = idx < question.path.length - 1;

                return (
                  <React.Fragment key={idx}>
                    {/* Club Node */}
                    {isHidden ? (
                      <div 
                        onClick={handlePlaceholderClick}
                        title={revealMode ? "Correct answer revealed!" : "Click to scroll down to options!"}
                        className={`px-5 py-3.5 rounded-2xl border font-black text-sm uppercase transition-all duration-500 shadow-sm flex flex-col items-center justify-center min-w-[120px] cursor-pointer active:scale-95 ${
                        revealMode 
                          ? "bg-emerald-500/20 border-emerald-500 text-emerald-400 animate-scale-in cursor-help" 
                          : "bg-brand-secondary/10 border-brand-secondary/50 text-brand-secondary animate-pulse hover:border-brand-secondary hover:shadow-[0_0_15px_rgba(245,158,11,0.2)] hover:scale-105"
                      }`}>
                        {revealMode ? (
                          <>
                            <span className="text-emerald-400 font-extrabold text-sm uppercase leading-snug">
                              {question.correctAnswer?.name}
                            </span>
                            <span className="text-[9px] text-emerald-500/80 font-bold uppercase tracking-wider mt-0.5 leading-none">
                              {question.correctAnswer?.league || "OTHER"}
                            </span>
                          </>
                        ) : (
                          sportCfg.careerPuzzle.hiddenNodeLabel
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center px-4 py-2.5 rounded-2xl bg-brand-dark/40 border border-brand-border/60 shadow-sm text-center">
                        <span className="text-brand-light font-bold text-xs uppercase leading-snug">
                          {clubName}
                        </span>
                        <span className="text-[9px] text-brand-textMuted font-bold uppercase tracking-wider mt-0.5 leading-none">
                          {clubLeague || "OTHER"}
                        </span>
                      </div>
                    )}

                    {/* Arrow */}
                    {showArrow && (
                      <ArrowRight className="w-4.5 h-4.5 text-brand-textMuted shrink-0 mx-0.5" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Result banner overlay if revealed */}
          {revealMode && (
            <div className="w-full flex flex-col gap-4">
              <div className={`w-full p-4 rounded-2xl border text-center font-black uppercase text-xs tracking-wider animate-scale-in ${
                roundFeedback === "CORRECT"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-400"
              }`}>
                {roundFeedback === "CORRECT" ? (
                  <span>🎉 Bravo! Correct answer: {question.correctAnswer?.name || "..."}</span>
                ) : roundFeedback === "TIMEOUT" ? (
                  <span>⏱️ Time Out! Correct answer: {question.correctAnswer?.name || "..."}</span>
                ) : (
                  <span>❌ Wrong Answer! Correct answer: {question.correctAnswer?.name || "..."}</span>
                )}
              </div>

              {/* Next Puzzle Action Button (Positioned high up for ideal UX) */}
              <button
                onClick={fetchNextQuestion}
                className="w-full py-4 bg-brand-primary text-brand-dark rounded-2xl text-xs font-black uppercase tracking-widest transition-all duration-300 hover:scale-[1.02] active:scale-95 shadow-[0_4px_20px_rgba(16,185,129,0.25)] border-none cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4.5 h-4.5 shrink-0" />
                {roundFeedback === "CORRECT" ? "Next Puzzle (Auto-advancing...)" : "Next Puzzle"}
              </button>

              {/* XP Progress Bar on Success */}
              {!isGuestSession && user && puzzleXPResult && roundFeedback === "CORRECT" && (
                <div className="w-full bg-brand-dark/40 border border-brand-border/30 p-5 rounded-2xl flex flex-col gap-3 text-left animate-scale-in">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] uppercase font-black tracking-widest text-brand-textMuted flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
                      Puzzle Solved XP
                    </span>
                    <span className="text-sm font-black text-emerald-450">
                      +{puzzleXPResult.xpAwarded} XP
                    </span>
                  </div>

                  {/* Level indicators */}
                  <div className="flex justify-between items-center text-xs font-bold text-brand-light mt-1">
                    <span>Level {puzzleXPResult.oldLevel}</span>
                    {puzzleXPResult.leveledUp && (
                      <span className="text-amber-400 animate-bounce flex items-center gap-1">
                        🎉 LEVEL UP! → Level {puzzleXPResult.newLevel}
                      </span>
                    )}
                    <span>Level {puzzleXPResult.leveledUp ? puzzleXPResult.newLevel : puzzleXPResult.oldLevel + 1}</span>
                  </div>

                  {/* Progress Bar Container */}
                  <div className="w-full bg-brand-dark/60 h-2.5 rounded-full overflow-hidden border border-brand-border/40 p-0.5 relative">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-1000 shadow-[0_0_12px_rgba(16,185,129,0.3)]"
                      style={{
                        width: `${puzzleXPResult.newXP % 100}%`
                      }}
                    />
                  </div>
                  
                  <p className="text-[9px] text-brand-textMuted font-bold text-center mt-0.5">
                    {puzzleXPResult.newXP % 100}/100 XP to next level
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Options / Multiple choice */}
          <div ref={optionsRef} className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            {(question.options || []).map((option) => {
              if (!option) return null;
              const isSelected = selectedOptionId === option.id;
              const isCorrectAnswer = question.correctAnswer ? option.id === question.correctAnswer.id : false;

              let btnClass = "glass-panel text-left p-5 rounded-2xl border transition-all duration-300 font-bold text-sm tracking-wide uppercase hover:scale-[1.02] active:scale-[0.98] flex items-center justify-between cursor-pointer";
              let statusIcon = null;

              if (revealMode) {
                btnClass += " pointer-events-none ";
                if (isCorrectAnswer) {
                  btnClass += " bg-emerald-500/20 border-emerald-500 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.15)] ";
                  statusIcon = <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />;
                } else if (isSelected) {
                  btnClass += " bg-rose-500/20 border-rose-500 text-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.15)] ";
                  statusIcon = <XCircle className="w-5 h-5 text-rose-400 shrink-0" />;
                } else {
                  btnClass += " border-brand-border/20 text-brand-textMuted opacity-50 ";
                }
              } else {
                btnClass += " border-brand-border/40 hover:border-brand-primary hover:text-brand-primary bg-brand-dark/20 ";
              }

              return (
                <button
                  key={option.id}
                  onClick={() => handleOptionClick(option)}
                  className={btnClass}
                  disabled={revealMode}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-brand-light font-bold text-sm tracking-wide">{option.name}</span>
                    {option.league && (
                      <span className="text-[10px] text-brand-textMuted uppercase font-semibold">
                        {option.league}
                      </span>
                    )}
                  </div>
                  {statusIcon}
                </button>
              );
            })}
          </div>

        </div>
      )}

      {/* Help Modal */}
      {showHelpModal && (
        <div
          onClick={() => setShowHelpModal(false)}
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md bg-gradient-to-b from-brand-primary/10 to-brand-dark glass-panel rounded-3xl border border-brand-primary/35 shadow-2xl p-8 flex flex-col gap-6 animate-scale-in"
          >
            {/* Close button */}
            <button
              onClick={() => setShowHelpModal(false)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/5 hover:bg-white/10 text-brand-textMuted hover:text-white transition-all cursor-pointer border-none"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-col items-center gap-3 text-center">
              <div className="p-4 bg-brand-primary/15 rounded-2xl text-brand-primary shadow-[0_0_15px_rgba(22,163,74,0.2)] animate-bounce-slow">
                <HelpCircle className="w-8 h-8 text-brand-primary" />
              </div>
              <h3 className="text-xl font-black text-brand-light uppercase tracking-wide">
                Career Puzzle Rules
              </h3>
              <p className="text-xs text-brand-textMuted font-bold uppercase tracking-widest leading-none">
                How to play the career puzzle mode
              </p>
            </div>

            <div className="flex flex-col gap-3 text-left">
              <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
                <span className="w-6 h-6 flex-shrink-0 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center text-xs font-black">1</span>
                <p className="text-xs text-brand-textMuted leading-relaxed">
                  {sportCfg.careerPuzzle.rule1}
                </p>
              </div>
              <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
                <span className="w-6 h-6 flex-shrink-0 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center text-xs font-black">2</span>
                <p className="text-xs text-brand-textMuted leading-relaxed">
                  {sportCfg.careerPuzzle.rule2Prefix}<span className="text-brand-secondary font-extrabold">{sportCfg.careerPuzzle.rule2Highlight}</span>{sportCfg.careerPuzzle.rule2Suffix}
                </p>
              </div>
              <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
                <span className="w-6 h-6 flex-shrink-0 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center text-xs font-black">3</span>
                <p className="text-xs text-brand-textMuted leading-relaxed">
                  {sportCfg.careerPuzzle.rule3}
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowHelpModal(false)}
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-white font-black text-xs uppercase tracking-wider py-3.5 rounded-xl transition-all shadow-md cursor-pointer active:scale-95 border-none"
            >
              Let's Play
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
