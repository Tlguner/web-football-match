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
  RotateCcw
} from "lucide-react";
import { logEvent } from "../utils/analytics";

export default function CareerPuzzle({ user, isGuestSession, onBack }) {
  const [gameStatus, setGameStatus] = useState("LOADING"); // 'LOADING', 'PLAYING', 'ERROR'
  const [question, setQuestion] = useState(null);
  const [timerSeconds, setTimerSeconds] = useState(30);
  const [selectedOptionId, setSelectedOptionId] = useState(null);
  const [revealMode, setRevealMode] = useState(false);
  const [roundFeedback, setRoundFeedback] = useState(null); // 'CORRECT', 'INCORRECT', 'TIMEOUT'
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  const timerRef = useRef(null);
  const activeRef = useRef(false);
  const isFetchingRef = useRef(false);

  useEffect(() => {
    activeRef.current = true;
    
    // Load best streak from localStorage
    const savedBest = localStorage.getItem("crossteam_puzzle_best_streak") || 0;
    setBestStreak(parseInt(savedBest, 10));

    fetchNextQuestion();

    return () => {
      activeRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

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

  // Fetch puzzle from backend
  const fetchNextQuestion = async () => {
    if (!activeRef.current || isFetchingRef.current) return;
    isFetchingRef.current = true;

    setGameStatus("LOADING");
    setSelectedOptionId(null);
    setRevealMode(false);
    setRoundFeedback(null);
    setTimerSeconds(30);

    try {
      const response = await fetch("/api/game/puzzle/question");
      if (!activeRef.current) return;

      if (response.ok) {
        const data = await response.json();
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

  // Handle Timeout
  const handleTimeout = () => {
    if (!activeRef.current) return;
    setRoundFeedback("TIMEOUT");
    setRevealMode(true);
    updateStreak(false);
    logEvent("PUZZLE_TIMEOUT", { playerName: question?.playerName }, user);
  };

  // Handle Option Click
  const handleOptionClick = (option) => {
    if (revealMode || gameStatus !== "PLAYING") return;

    const isCorrect = option.id === question.correctAnswer.id;
    setSelectedOptionId(option.id);
    setRoundFeedback(isCorrect ? "CORRECT" : "INCORRECT");
    setRevealMode(true);
    updateStreak(isCorrect);

    logEvent("PUZZLE_ANSWER", {
      playerName: question.playerName,
      isCorrect: isCorrect,
      timeSpent: 30 - timerSeconds
    }, user);
  };

  // Update streak logic
  const updateStreak = (isCorrect) => {
    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      if (nextStreak > bestStreak) {
        setBestStreak(nextStreak);
        localStorage.setItem("crossteam_puzzle_best_streak", nextStreak.toString());
      }
    } else {
      setStreak(0);
    }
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
        <div className="flex items-center gap-2 text-brand-primary bg-brand-primary/10 border border-brand-primary/30 rounded-xl px-4 py-1.5 text-xs font-black tracking-widest uppercase shadow-sm">
          <HelpCircle className="w-4 h-4 text-brand-primary animate-pulse" />
          <span>CAREER PUZZLE</span>
        </div>
      </div>

      {/* Stats bar */}
      <div className="w-full flex justify-between items-center mb-6 px-1 text-xs">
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
            <span className="text-[10px] font-black text-brand-primary tracking-widest uppercase">GUESS THE MISSING CLUB FOR:</span>
            <h1 className="text-3xl font-black text-brand-light tracking-wide uppercase px-2">
              {question.playerName}
            </h1>
            <p className="text-[10px] text-brand-textMuted uppercase tracking-widest font-black">
              {question.playerPosition} | {question.playerCountry}
            </p>
          </div>

          {/* Timeline / Path rendering */}
          <div className="w-full glass-panel p-8 rounded-3xl border border-brand-border/40 my-2 flex flex-col gap-4 items-center">
            <span className="text-[10px] text-brand-textMuted font-black tracking-widest uppercase mb-1">CAREER PATH TIMELINE (CHRONOLOGICAL)</span>
            
            <div className="w-full flex flex-wrap items-center justify-center gap-y-4 gap-x-2">
              {question.path.map((club, idx) => {
                const isHidden = club === "?";
                const showArrow = idx < question.path.length - 1;

                return (
                  <React.Fragment key={idx}>
                    {/* Club Node */}
                    {isHidden ? (
                      <div className={`px-5 py-3.5 rounded-2xl border font-black text-sm uppercase transition-all duration-500 shadow-sm flex items-center justify-center min-w-[120px] ${
                        revealMode 
                          ? "bg-emerald-500/20 border-emerald-500 text-emerald-400 animate-scale-in" 
                          : "bg-brand-secondary/10 border-brand-secondary/50 text-brand-secondary animate-pulse"
                      }`}>
                        {revealMode ? question.correctAnswer.name : "❓ Which Club?"}
                      </div>
                    ) : (
                      <div className="px-4 py-3 rounded-2xl bg-brand-dark/40 border border-brand-border/60 text-brand-light font-bold text-xs uppercase shadow-sm">
                        {club}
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
            <div className={`w-full p-4 rounded-2xl border text-center font-black uppercase text-xs tracking-wider animate-scale-in ${
              roundFeedback === "CORRECT"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                : roundFeedback === "TIMEOUT"
                ? "bg-rose-500/10 border-rose-500/30 text-rose-400"
                : "bg-rose-500/10 border-rose-500/30 text-rose-400"
            }`}>
              {roundFeedback === "CORRECT" ? (
                <span>🎉 Bravo! Correct answer: {question.correctAnswer.name}</span>
              ) : roundFeedback === "TIMEOUT" ? (
                <span>⏱️ Time Out! Correct answer: {question.correctAnswer.name}</span>
              ) : (
                <span>❌ Wrong Answer! Correct answer: {question.correctAnswer.name}</span>
              )}
            </div>
          )}

          {/* Options / Multiple choice */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            {question.options.map((option) => {
              const isSelected = selectedOptionId === option.id;
              const isCorrectAnswer = option.id === question.correctAnswer.id;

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

          {/* Action button */}
          {revealMode && (
            <button
              onClick={fetchNextQuestion}
              className="mt-4 w-full sm:w-auto px-10 py-4 bg-brand-primary text-brand-dark rounded-2xl text-xs font-black uppercase tracking-widest transition-all duration-300 hover:scale-105 active:scale-95 shadow-[0_4px_20px_rgba(16,185,129,0.25)] border-none cursor-pointer flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4.5 h-4.5 shrink-0" />
              Next Puzzle
            </button>
          )}
        </div>
      )}
    </div>
  );
}
