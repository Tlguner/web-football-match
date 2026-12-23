import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { logEvent } from "../utils/analytics";
import { playCorrect, playWrong, playTimeout, playStreak, playLevelUp } from "../utils/sounds";
import { getActiveSportConfig, withSport, sportKey } from "../config/sport";
import {
  Shield,
  Trophy,
  Heart,
  Timer,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Play,
  Sparkles,
  Award,
  Flame,
  RotateCcw,
  Star,
} from "lucide-react";

export default function SinglePlayer({ user, isGuestSession, selfName, setUser, onBack }) {
  const navigate = useNavigate();
  const sportCfg = getActiveSportConfig();

  // Core Game State
  const [gameState, setGameState] = useState("MODE_SELECT"); // 'MODE_SELECT', 'PLAYING', 'GAME_OVER'
  const [difficulty, setDifficulty] = useState("easy"); // 'easy', 'normal', 'hard'

  const [streak, setStreak] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [isNewHighScore, setIsNewHighScore] = useState(false);
  const [loadingQuestion, setLoadingQuestion] = useState(false);

  // Question details
  const [question, setQuestion] = useState(null); // { team1, team2, options, correctAnswer, commonPlayerNames, commonPlayersDetails }

  // Game Play states
  const [timerSeconds, setTimerSeconds] = useState(15);
  const [selectedOptionId, setSelectedOptionId] = useState(null);
  const [revealMode, setRevealMode] = useState(false); // Reveal mode shows round answers after selection

  // Feedback animations
  const [roundFeedback, setRoundFeedback] = useState(null); // 'CORRECT', 'INCORRECT', 'TIMEOUT'

  const timerRef = useRef(null);
  const feedbackTimeoutRef = useRef(null);
  const isActiveRef = useRef(false);
  const sessionIdRef = useRef(null);

  // XP & Level-up states (server-authoritative)
  const [accumulatedXP, setAccumulatedXP] = useState(0);
  const [gameOverXPResult, setGameOverXPResult] = useState(null); // { xpAwarded, oldXP, newXP, oldLevel, newLevel, leveledUp }

  // Safely clean up timers and timeouts on unmount
  useEffect(() => {
    return () => {
      isActiveRef.current = false;
      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // Load High Score dynamically based on difficulty and auth status
  useEffect(() => {
    if (!isGuestSession && user) {
      setHighScore(user.singleplayer_highscore || 0);
    } else {
      const name = selfName || "anonymous_guest";
      const key = sportKey(`crossteam_clash_singleplayer_highscore_${difficulty}_guest_${name}`);
      const guestHighScore =
        localStorage.getItem(key) ||
        localStorage.getItem(sportKey(`crossteam_clash_singleplayer_highscore_guest_${name}`)) ||
        0;
      setHighScore(parseInt(guestHighScore, 10));
    }
  }, [user, isGuestSession, selfName, difficulty, gameState]);

  // Timer loop
  useEffect(() => {
    if (gameState !== "PLAYING" || revealMode) {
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
  }, [gameState, revealMode, question]);

  // Handle Timeout (loss of a life)
  const handleTimeout = async () => {
    if (!isActiveRef.current) return;

    playTimeout();
    setRoundFeedback("TIMEOUT");
    setRevealMode(true);

    let nextLives = Math.max(0, lives - 1);
    let finalStreak = streak;
    let runXPResult = null;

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
        // Server restarted or session expired — reset cleanly so UI and server never desync
        sessionIdRef.current = null;
        setStreak(0);
        setLives(3);
        setRevealMode(false);
        setRoundFeedback(null);
        alert("Your game session expired (server restarted or timed out). Please start a new run.");
        setGameState("MODE_SELECT");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        nextLives = typeof data.lives === 'number' ? data.lives : nextLives;
        finalStreak = typeof data.streak === 'number' ? data.streak : finalStreak;
        runXPResult = data.runXPResult || null;
        setQuestion((prev) => ({
          ...prev,
          correctAnswer: data.correctAnswer,
          commonPlayersDetails: data.commonPlayersDetails || []
        }));
      }
    } catch (err) {
      console.error("Timeout verification error:", err);
    }

    setLives(nextLives);

    if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);

    if (nextLives <= 0) {
      feedbackTimeoutRef.current = setTimeout(
        () => handleGameOver(finalStreak, runXPResult),
        3000,
      );
    } else {
      feedbackTimeoutRef.current = setTimeout(() => fetchNextQuestion(), 3000);
    }
  };

  // Fetch a new question from backend API based on difficulty
  const fetchNextQuestion = async () => {
    if (!isActiveRef.current) return;

    setLoadingQuestion(true);
    setSelectedOptionId(null);
    setRevealMode(false);
    setRoundFeedback(null);
    setTimerSeconds(15);

    try {
      const sessionParam = sessionIdRef.current ? `&sessionId=${encodeURIComponent(sessionIdRef.current)}` : "";
      const response = await fetch(
        withSport(`/api/game/singleplayer/question?difficulty=${difficulty}${sessionParam}`),
      );
      if (!isActiveRef.current) return;

      if (response.status === 410) {
        sessionIdRef.current = null;
        setStreak(0);
        setLives(0);
        alert("Your game session expired. Please start a new run.");
        setGameState("MODE_SELECT");
        return;
      }

      if (response.ok) {
        const data = await response.json();
        if (data.sessionId) sessionIdRef.current = data.sessionId;
        if (typeof data.lives === "number") setLives(data.lives);
        if (typeof data.streak === "number") setStreak(data.streak);
        setQuestion(data);
      } else {
        alert("Error loading next question. Please try again.");
      }
    } catch (err) {
      console.error("Failed to load question:", err);
    } finally {
      if (isActiveRef.current) {
        setLoadingQuestion(false);
      }
    }
  };

  // Start the Game
  const startGame = async (chosenDifficulty) => {
    isActiveRef.current = true;
    sessionIdRef.current = null;
    setDifficulty(chosenDifficulty);
    setLives(3);
    setStreak(0);
    setIsNewHighScore(false);
    setGameState("PLAYING");
    setAccumulatedXP(0);
    setGameOverXPResult(null);

    logEvent("SINGLEPLAYER_PLAY", { difficulty: chosenDifficulty }, user);

    // Reset round-specific states
    setSelectedOptionId(null);
    setRevealMode(false);
    setRoundFeedback(null);

    // Set loading and fetch first question
    setLoadingQuestion(true);
    try {
      const response = await fetch(
        withSport(`/api/game/singleplayer/question?difficulty=${chosenDifficulty}&newSession=1`),
      );
      if (!isActiveRef.current) return;

      if (response.ok) {
        const data = await response.json();
        if (data.sessionId) sessionIdRef.current = data.sessionId;
        setQuestion(data);
        setTimerSeconds(15);
      } else {
        alert("Failed to connect to game server. Please try again.");
        setGameState("MODE_SELECT");
      }
    } catch (err) {
      console.error(err);
      if (isActiveRef.current) {
        setGameState("MODE_SELECT");
      }
    } finally {
      if (isActiveRef.current) {
        setLoadingQuestion(false);
      }
    }
  };

  // Handle Trivia option click
  const handleOptionClick = async (option) => {
    if (revealMode || loadingQuestion || !isActiveRef.current) return;

    if (timerRef.current) clearInterval(timerRef.current);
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
        // Server restarted or session expired — reset cleanly so UI and server never desync
        sessionIdRef.current = null;
        setStreak(0);
        setLives(3);
        setRevealMode(false);
        setRoundFeedback(null);
        alert("Your game session expired (server restarted or timed out). Please start a new run.");
        setGameState("MODE_SELECT");
        return;
      }
      if (res.ok) {
        serverData = await res.json();
        isCorrect = serverData.isCorrect;
        setQuestion((prev) => ({
          ...prev,
          correctAnswer: serverData.correctAnswer,
          commonPlayersDetails: serverData.commonPlayersDetails || []
        }));
      }
    } catch (err) {
      console.error("Answer verification error:", err);
    }

    logEvent("GUESS_SUBMIT", {
      game_mode: "singleplayer",
      player_name: option.name,
      correct: isCorrect,
      team_a: question?.team1?.name,
      team_b: question?.team2?.name,
      difficulty
    }, user);

    if (isCorrect) {
      const nextStreak = typeof serverData?.streak === 'number' ? serverData.streak : streak + 1;
      const nextLives = typeof serverData?.lives === 'number' ? serverData.lives : (nextStreak % 5 === 0 ? Math.min(3, lives + 1) : lives);

      // Play streak sound at milestones, otherwise normal correct sound
      if (nextStreak > 0 && nextStreak % 5 === 0) {
        playStreak();
      } else {
        playCorrect();
      }

      setRoundFeedback("CORRECT");
      setStreak(nextStreak);
      setLives(nextLives);

      if (serverData?.newHighScore || nextStreak > highScore) {
        const updatedHigh = typeof serverData?.highScore === 'number' ? serverData.highScore : nextStreak;
        setHighScore(updatedHigh);
        setIsNewHighScore(true);
      }

      // Sync server-awarded XP & highscore into user profile state
      if (serverData?.accumulatedXP !== undefined) {
        setAccumulatedXP(serverData.accumulatedXP);
      }
      if (!isGuestSession && setUser && (serverData?.xpResult || serverData?.newHighScore)) {
        setUser((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            ...(serverData.xpResult ? { xp: serverData.xpResult.newXP, level: serverData.xpResult.newLevel } : {}),
            ...(serverData.newHighScore ? { singleplayer_highscore: serverData.highScore } : {}),
          };
        });
      }

      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
      feedbackTimeoutRef.current = setTimeout(() => fetchNextQuestion(), 3000);
    } else {
      playWrong();
      setRoundFeedback(serverData?.timedOut ? "TIMEOUT" : "INCORRECT");
      const nextLives = typeof serverData?.lives === 'number' ? serverData.lives : Math.max(0, lives - 1);
      const finalStreak = typeof serverData?.streak === 'number' ? serverData.streak : streak;
      setLives(nextLives);

      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
      if (nextLives <= 0) {
        feedbackTimeoutRef.current = setTimeout(
          () => handleGameOver(finalStreak, serverData?.runXPResult || null),
          3000,
        );
      } else {
        feedbackTimeoutRef.current = setTimeout(
          () => fetchNextQuestion(),
          3000,
        );
      }
    }
  };

  // Handle Game Over (authenticated highscore & XP were already persisted server-side!)
  const handleGameOver = async (finalScore, runXPResult = null) => {
    if (!isActiveRef.current) return;

    sessionIdRef.current = null;
    setGameState("GAME_OVER");
    if (timerRef.current) clearInterval(timerRef.current);

    if (isGuestSession || !user) {
      const name = selfName || "anonymous_guest";
      const key = sportKey(`crossteam_clash_singleplayer_highscore_${difficulty}_guest_${name}`);
      const fallbackKey = sportKey(`crossteam_clash_singleplayer_highscore_guest_${name}`);

      const currentLocal = localStorage.getItem(key);
      const currentHighScore = currentLocal ? parseInt(currentLocal, 10) : 0;
      if (finalScore > currentHighScore) {
        localStorage.setItem(key, finalScore.toString());
      }

      const currentGlobalLocal = localStorage.getItem(fallbackKey);
      const currentGlobalHighScore = currentGlobalLocal ? parseInt(currentGlobalLocal, 10) : 0;
      if (finalScore > currentGlobalHighScore) {
        localStorage.setItem(fallbackKey, finalScore.toString());
      }
    } else if (runXPResult) {
      if (runXPResult.leveledUp) {
        playLevelUp();
      }
      setGameOverXPResult(runXPResult);
    }
  };

  // Styles based on remaining timer
  const getTimerStyles = () => {
    const ratio = timerSeconds / 15;
    if (ratio <= 0.3)
      return {
        barColor: "bg-rose-500 shadow-[0_0_12px_rgba(239,68,68,0.5)]",
        textColor: "text-rose-500 animate-pulse font-black",
      };
    if (ratio <= 0.6)
      return {
        barColor: "bg-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.5)]",
        textColor: "text-amber-500 font-bold",
      };
    return {
      barColor: "bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.5)]",
      textColor: "text-emerald-400 font-bold",
    };
  };

  const timerRatio = timerSeconds / 15;
  const timeStyles = getTimerStyles();

  // Helper gradient colors for matchup team cards (sleek, sustainable white-glass style)
  const getCardColor = () => {
    return "from-white/10 to-white/5 border-white/20 text-white shadow-[0_0_15px_rgba(255,255,255,0.05)] hover:border-white/40 transition-all duration-300";
  };

  return (
    <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-4 sm:py-8 flex flex-col justify-center relative z-20">



      {/* 1. DIFFICULTY SELECT SCREEN */}
      {gameState === "MODE_SELECT" && (
        <div className="glass-panel p-8 sm:p-12 rounded-3xl border border-brand-primary/30 flex flex-col gap-8 shadow-2xl relative animate-scale-in text-center">
          <button
            onClick={onBack}
            className="absolute top-6 left-6 px-4 py-2 bg-brand-dark/30 hover:bg-brand-primary/10 border border-brand-border/40 hover:border-brand-primary/50 text-brand-textMuted hover:text-brand-light flex items-center gap-2 text-xs font-black uppercase tracking-wider group transition-all duration-300 rounded-xl hover:scale-105 active:scale-95 shadow-[0_0_10px_rgba(0,0,0,0.1)] hover:shadow-[0_0_15px_rgba(16,185,129,0.15)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform duration-300" />{" "}
            Back to Menu
          </button>

          <div className="flex flex-col items-center gap-3 mt-4">
            <div className="bg-brand-primary/10 text-brand-primary p-4 rounded-3xl shadow-[0_0_20px_rgba(16,185,129,0.2)]">
              <Award className="w-10 h-10 fill-brand-primary/10" />
            </div>
            <h2 className="text-3xl font-black tracking-wide text-brand-light uppercase">
              Single Player Mode
            </h2>
            <p className="text-xs text-brand-textMuted max-w-lg leading-relaxed font-bold">
              Test your knowledge! Find the common player who played for both
              teams within the time limit and build the longest streak!
            </p>
          </div>

          {/* Difficulty Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full mt-4">
            {/* Easy Mode Card */}
            <div className="glass-panel p-6 rounded-2xl border border-emerald-500/10 hover:border-emerald-500/40 flex flex-col items-center justify-between gap-6 transition-all duration-300 hover:translate-y-[-2px] group">
              <div className="flex flex-col items-center gap-2">
                <h3 className="text-lg font-black uppercase text-emerald-400">
                  Easy Mode
                </h3>
                <p className="text-xs text-brand-textMuted text-center max-w-[200px] leading-relaxed mt-2 font-bold">
                  {sportCfg.singlePlayer.easyDesc}
                </p>
              </div>
              <button
                onClick={() => startGame("easy")}
                className="w-full bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-widest py-3.5 rounded-xl border-b-4 border-emerald-700 active:translate-y-[2px] active:border-b transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                Play Easy Mode <Play className="w-3.5 h-3.5 fill-current" />
              </button>
            </div>

            {/* Normal Mode Card */}
            <div className="glass-panel p-6 rounded-2xl border border-amber-500/10 hover:border-amber-500/40 flex flex-col items-center justify-between gap-6 transition-all duration-300 hover:translate-y-[-2px] group">
              <div className="flex flex-col items-center gap-2">
                <h3 className="text-lg font-black uppercase text-amber-400">
                  Normal Mode
                </h3>
                <p className="text-xs text-brand-textMuted text-center max-w-[200px] leading-relaxed mt-2 font-bold">
                  {sportCfg.singlePlayer.normalDesc}
                </p>
              </div>
              <button
                onClick={() => startGame("normal")}
                className="w-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-black uppercase tracking-widest py-3.5 rounded-xl border-b-4 border-amber-700 active:translate-y-[2px] active:border-b transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                Play Normal Mode <Play className="w-3.5 h-3.5 fill-current" />
              </button>
            </div>

            {/* Hard Mode Card */}
            <div className="glass-panel p-6 rounded-2xl border border-rose-500/10 hover:border-rose-500/40 flex flex-col items-center justify-between gap-6 transition-all duration-300 hover:translate-y-[-2px] group">
              <div className="flex flex-col items-center gap-2">
                <h3 className="text-lg font-black uppercase text-rose-450">
                  Hard Mode
                </h3>
                <p className="text-xs text-brand-textMuted text-center max-w-[200px] leading-relaxed mt-2 font-bold">
                  {sportCfg.singlePlayer.hardDesc}
                </p>
              </div>
              <button
                onClick={() => startGame("hard")}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-widest py-3.5 rounded-xl border-b-4 border-rose-800 active:translate-y-[2px] active:border-b transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                Play Hard Mode <Play className="w-3.5 h-3.5 fill-current" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. GAME PLAYING SCREEN */}
      {gameState === "PLAYING" && (
        <div className="flex flex-col gap-6 w-full">
          {/* Header Panel */}
          <div className="w-full flex justify-between items-center bg-brand-dark/40 border border-brand-border/30 rounded-2xl p-4 animate-fade-in">
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      "Are you sure you want to exit? Your current single player streak will be reset.",
                    )
                  ) {
                    isActiveRef.current = false;
                    if (feedbackTimeoutRef.current)
                      clearTimeout(feedbackTimeoutRef.current);
                    setGameState("MODE_SELECT");
                    if (timerRef.current) clearInterval(timerRef.current);
                  }
                }}
                className="p-2.5 bg-brand-dark/50 border border-brand-border/40 hover:bg-rose-500/10 hover:border-rose-500/50 text-brand-textMuted hover:text-rose-400 rounded-xl transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer shadow-[0_0_10px_rgba(0,0,0,0.1)] hover:shadow-[0_0_15px_rgba(239,68,68,0.2)]"
                title="Exit Game"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <p className="text-xs font-black uppercase text-brand-light flex items-center gap-1.5">
                  Single Player:{" "}
                  {difficulty === "easy"
                    ? "Easy Mode"
                    : difficulty === "normal"
                      ? "Normal Mode"
                      : "Hard Mode"}
                </p>
                <p className="text-[9px] uppercase font-extrabold text-brand-textMuted flex items-center gap-1.5 mt-0.5">
                  High Score: {highScore} Streak
                </p>
              </div>
            </div>

            {/* Streak & Hearts */}
            <div className="flex items-center gap-4">
              {/* Score / Streak */}
              <div className="flex flex-col items-end">
                <span className="text-[9px] uppercase font-black tracking-widest text-brand-textMuted leading-none">
                  Current Streak
                </span>
                <span className="text-xl font-black text-brand-primary font-mono flex items-center gap-1 leading-none mt-1 animate-pulse">
                  <Flame className="w-5 h-5 text-brand-accent fill-brand-accent" />{" "}
                  {streak}
                </span>
              </div>

              <div className="h-6 w-px bg-brand-border/30" />

              {/* Lives */}
              <div className="flex items-center gap-1 animate-scale-in">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Heart
                    key={i}
                    className={`w-5 h-5 transition-all duration-300 ${
                      i < lives
                        ? "text-rose-500 fill-rose-500/80 filter drop-shadow-[0_0_6px_rgba(244,63,94,0.4)] animate-bounce-slow"
                        : "text-slate-650 opacity-30"
                    }`}
                    style={{ animationDelay: `${i * 150}ms` }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Question / Gameplay Board */}
          <div className="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-brand-primary/30 flex flex-col gap-4 sm:gap-6 shadow-2xl relative overflow-hidden">
            {/* Loading Indicator */}
            {loadingQuestion ? (
              <div className="py-20 flex flex-col items-center justify-center gap-4 animate-pulse">
                <div className="w-10 h-10 border-4 border-brand-primary border-t-transparent rounded-full animate-spin" />
                <p className="text-xs uppercase font-extrabold tracking-widest text-brand-textMuted">
                  Loading Next Question...
                </p>
              </div>
            ) : question ? (
              <>
                {/* 1. Timer indicator */}
                <div className="w-full flex flex-col gap-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-brand-textMuted font-bold flex items-center gap-1">
                      <Timer className="w-4 h-4 text-brand-primary" /> Time
                    </span>
                    <span
                      className={`font-mono text-sm tracking-wider ${timeStyles.textColor}`}
                    >
                      {timerSeconds}s
                    </span>
                  </div>
                  <div className="w-full bg-brand-dark/60 h-2 rounded-full overflow-hidden border border-brand-border/40 p-0.5">
                    <div
                      className={`h-full rounded-full ${timeStyles.barColor}`}
                      style={{
                        width: `${timerRatio * 100}%`,
                        transition: timerSeconds === 15 || timerSeconds === 0 ? "none" : "width 1s linear"
                      }}
                    />
                  </div>
                </div>

                {/* 2. Matchup Cards */}
                <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4 justify-center w-full mt-1 sm:mt-2 select-none animate-scale-in">
                  <div
                    className={`px-4 py-3 sm:px-6 sm:py-4 rounded-xl sm:rounded-2xl border text-center flex-1 min-w-[120px] sm:min-w-[150px] shadow-md flex flex-col gap-0.5 bg-gradient-to-br ${getCardColor(question.team1.name)}`}
                  >
                    <span className="text-base sm:text-xl font-black leading-tight text-white">
                      {question.team1.name}
                    </span>
                    <span className="text-[9px] uppercase tracking-wider font-extrabold text-brand-textMuted">
                      {question.team1.league}
                    </span>
                  </div>
                  <span className="font-extrabold text-xs sm:text-sm text-brand-secondary uppercase bg-brand-secondary/10 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-full border border-brand-secondary/20">
                    VS
                  </span>
                  <div
                    className={`px-4 py-3 sm:px-6 sm:py-4 rounded-xl sm:rounded-2xl border text-center flex-1 min-w-[120px] sm:min-w-[150px] shadow-md flex flex-col gap-0.5 bg-gradient-to-br ${getCardColor(question.team2.name)}`}
                  >
                    <span className="text-base sm:text-xl font-black leading-tight text-white">
                      {question.team2.name}
                    </span>
                    <span className="text-[9px] uppercase tracking-wider font-extrabold text-brand-textMuted">
                      {question.team2.league}
                    </span>
                  </div>
                </div>

                {/* Question Text */}
                <p className="text-brand-textMuted text-xs text-center font-bold uppercase tracking-wider leading-relaxed">
                  {sportCfg.singlePlayer.questionPrompt}
                </p>

                {/* Options Grid (Multiple Choice) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4 mt-1 sm:mt-2">
                  {question.options.map((option) => {
                    const isSelected = selectedOptionId === option.id;
                    const isCorrect = question.correctAnswer ? option.id === question.correctAnswer.id : false;

                    let btnStyle =
                      "bg-brand-dark/20 border-brand-border/40 text-brand-light hover:border-brand-primary/40 hover:bg-brand-primary/5 active:scale-[0.99]";
                    let statusIcon = null;

                    if (revealMode) {
                      if (isCorrect) {
                        btnStyle =
                          "bg-emerald-500/10 border-emerald-500/40 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.15)] font-black scale-[1.01]";
                        statusIcon = (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        );
                      } else if (isSelected) {
                        btnStyle =
                          "bg-rose-500/10 border-rose-500/40 text-rose-300 shadow-[0_0_15px_rgba(244,63,94,0.15)] font-black";
                        statusIcon = (
                          <XCircle className="w-4 h-4 text-rose-400" />
                        );
                      } else {
                        btnStyle =
                          "bg-brand-dark/10 border-brand-border/20 text-slate-400 opacity-60 pointer-events-none";
                      }
                    }

                    return (
                      <button
                        key={option.id}
                        onClick={() => handleOptionClick(option)}
                        disabled={revealMode}
                        className={`p-3 sm:p-4 rounded-xl border text-left flex justify-between items-center transition-all duration-200 cursor-pointer ${btnStyle}`}
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-bold truncate">
                            {option.name}
                          </span>
                          <span className="text-[9px] uppercase tracking-wider text-brand-textMuted mt-0.5">
                            {[option.country, option.position].filter(Boolean).join(" • ")}
                          </span>
                        </div>
                        {statusIcon}
                      </button>
                    );
                  })}
                </div>

                {/* 4. ROUND REVEAL FEEDBACK OVERLAYS */}
                {revealMode && roundFeedback && (
                  <div className="mt-2 sm:mt-4 border-t border-brand-border/30 pt-2 sm:pt-4 flex flex-col gap-2 sm:gap-4 animate-scale-in">
                    {/* Status Alert Banner */}
                    <div
                      className={`p-2.5 sm:p-4 rounded-xl flex items-center justify-center gap-2 sm:gap-3 text-center border ${
                        roundFeedback === "CORRECT"
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                          : "bg-rose-500/10 border-rose-500/30 text-rose-300 animate-pulse"
                      }`}
                    >
                      <span className="text-sm sm:text-xl font-bold">
                        {roundFeedback === "CORRECT"
                          ? ((streak + 1) % 5 === 0 ? "❤️ EXTRA LIFE!" : "🏆 CORRECT ANSWER!")
                          : roundFeedback === "TIMEOUT"
                            ? "⏰ TIME'S UP!"
                            : "❌ INCORRECT ANSWER!"}
                      </span>
                      <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider">
                        {roundFeedback === "CORRECT"
                          ? ((streak + 1) % 5 === 0 ? "+1 Heart" : "+1 Streak Point")
                          : "-1 Life Lost"}
                      </span>
                    </div>

                    {/* Revealing common players */}
                    {question?.commonPlayersDetails && question.commonPlayersDetails.length > 0 && (
                      <div className="flex flex-col gap-1.5 sm:gap-3">
                        <h4 className="text-[10px] font-black uppercase tracking-widest text-brand-textMuted">
                          Common Players ({question.commonPlayersDetails.length})
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2 max-h-[100px] sm:max-h-[160px] overflow-y-auto pr-1 select-none">
                          {question.commonPlayersDetails.map((player) => (
                            <div
                              key={player.name}
                              className="p-3 bg-brand-card/30 border border-brand-border/20 rounded-xl flex flex-col gap-0.5 text-left"
                            >
                              <span className="font-extrabold text-xs text-brand-light">
                                {player.name}
                              </span>
                              <span className="text-[9px] text-brand-textMuted">
                                {[player.country, player.position].filter(Boolean).join(" • ")}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* 3. GAME OVER SCREEN */}
      {gameState === "GAME_OVER" && (
        <div className="glass-panel p-8 sm:p-12 rounded-3xl border border-rose-500/30 flex flex-col gap-8 shadow-2xl relative overflow-hidden animate-scale-in text-center max-w-lg mx-auto w-full">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-500 to-rose-700 opacity-80" />

          <div className="flex flex-col items-center gap-4 mt-2">
            <div className="p-4 bg-rose-500/10 text-rose-500 rounded-3xl animate-bounce shadow-[0_0_20px_rgba(239,68,68,0.15)]">
              <XCircle className="w-12 h-12 text-rose-500" />
            </div>

            <div>
              <h2 className="text-3xl font-black tracking-wide text-rose-500 uppercase">
                GAME OVER!
              </h2>
              <p className="text-xs text-brand-textMuted mt-1 leading-relaxed font-bold">
                You ran out of lives. Your streak in{" "}
                {difficulty === "easy"
                  ? "Easy"
                  : difficulty === "normal"
                    ? "Normal"
                    : "Hard"}{" "}
                mode has ended.
              </p>
            </div>

            <div className="w-full flex flex-col sm:flex-row gap-4 justify-center items-center mt-3 bg-brand-dark/40 border border-brand-border/30 p-5 rounded-2xl shadow-inner">
              <div className="flex-1 flex flex-col items-center">
                <span className="text-[10px] uppercase font-black tracking-widest text-brand-textMuted">
                  Your Streak
                </span>
                <span className="text-3xl font-black text-white font-mono mt-1 flex items-center gap-1.5 animate-pulse">
                  <Flame className="w-7 h-7 text-brand-accent fill-brand-accent" />{" "}
                  {streak}
                </span>
              </div>
              <div className="h-px sm:h-12 w-full sm:w-px bg-brand-border/30" />
              <div className="flex-1 flex flex-col items-center">
                <span className="text-[10px] uppercase font-black tracking-widest text-brand-textMuted">
                  Mode High Score
                </span>
                <span className="text-3xl font-black text-brand-primary font-mono mt-1 flex items-center gap-1">
                  <Trophy className="w-7 h-7 text-brand-accent fill-brand-accent/15" />{" "}
                  {highScore}
                </span>
              </div>
            </div>

            {isNewHighScore && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-black px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(16,185,129,0.1)] animate-bounce mt-1.5 uppercase tracking-wide">
                <Sparkles className="w-4 h-4 fill-emerald-500 text-emerald-400" />{" "}
                New High Score!
              </div>
            )}

            {/* XP Gained & Progress Bar */}
            {!isGuestSession && user && gameOverXPResult && (
              <div className="w-full bg-brand-dark/40 border border-brand-border/30 p-5 rounded-2xl flex flex-col gap-3 mt-4 text-left animate-scale-in">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] uppercase font-black tracking-widest text-brand-textMuted flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
                    XP Earned This Run
                  </span>
                  <span className="text-sm font-black text-emerald-450">
                    +{gameOverXPResult.xpAwarded} XP
                  </span>
                </div>

                {/* Level indicators */}
                <div className="flex justify-between items-center text-xs font-bold text-brand-light mt-1">
                  <span>Level {gameOverXPResult.oldLevel}</span>
                  {gameOverXPResult.leveledUp && (
                    <span className="text-amber-400 animate-bounce flex items-center gap-1">
                      🎉 LEVEL UP! → Level {gameOverXPResult.newLevel}
                    </span>
                  )}
                  <span>Level {gameOverXPResult.leveledUp ? gameOverXPResult.newLevel : gameOverXPResult.oldLevel + 1}</span>
                </div>

                {/* Progress Bar Container */}
                <div className="w-full bg-brand-dark/60 h-3 rounded-full overflow-hidden border border-brand-border/40 p-0.5 relative">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-1000 shadow-[0_0_12px_rgba(16,185,129,0.3)]"
                    style={{
                      width: `${gameOverXPResult.newXP % 100}%`
                    }}
                  />
                </div>
                
                <p className="text-[9px] text-brand-textMuted font-bold text-center mt-0.5">
                  {gameOverXPResult.newXP % 100}/100 XP to next level
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 w-full mt-4">
            <button
              onClick={() => startGame(difficulty)}
              className="w-full bg-brand-primary hover:bg-brand-primary/95 text-white text-xs font-black uppercase tracking-widest py-3.5 rounded-xl border-b-4 border-emerald-700 active:translate-y-[2px] active:border-b transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Play Again
            </button>
            <div className="flex flex-col sm:flex-row gap-3 w-full">
              <button
                onClick={() => setGameState("MODE_SELECT")}
                className="flex-1 bg-brand-dark/50 border border-brand-border/40 hover:bg-brand-dark text-brand-light text-xs font-black uppercase tracking-widest py-3 rounded-xl transition-all cursor-pointer hover:border-brand-primary/30"
              >
                Change Difficulty
              </button>
              <button
                onClick={onBack}
                className="flex-1 bg-brand-dark/50 border border-brand-border/40 hover:bg-rose-500/10 hover:border-rose-500/30 text-brand-textMuted hover:text-rose-450 text-xs font-black uppercase tracking-widest py-3 rounded-xl transition-all cursor-pointer"
              >
                Back to Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
