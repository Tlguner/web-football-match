import React, { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Calendar,
  Share2,
  Clock,
  Sparkles,
  Award,
  CheckCircle2,
  XCircle,
  AlertCircle,
  TrendingUp,
  User,
  Heart,
  HelpCircle,
  Copy
} from "lucide-react";
import { logEvent } from "../utils/analytics";

export default function DailyChallenge({ user, isGuestSession, onBack }) {
  const [gameStatus, setGameStatus] = useState("LOADING"); // 'LOADING', 'READY', 'PLAYING', 'COMPLETED'
  const [challengeData, setChallengeData] = useState(null);
  const [timerSeconds, setTimerSeconds] = useState(30);
  const [selectedOptionId, setSelectedOptionId] = useState(null);
  const [revealMode, setRevealMode] = useState(false);
  const [attemptResult, setAttemptResult] = useState(null); // 'CORRECT', 'INCORRECT', 'TIMEOUT'
  const [secondsSpent, setSecondsSpent] = useState(0);
  const [copied, setCopied] = useState(false);

  // Time remaining to next daily challenge (midnight)
  const [timeToNext, setTimeToNext] = useState("");

  const timerRef = useRef(null);
  const countdownRef = useRef(null);
  const activeRef = useRef(false);

  useEffect(() => {
    activeRef.current = true;
    fetchDailyChallenge();

    // Start countdown timer to midnight
    updateCountdown();
    countdownRef.current = setInterval(updateCountdown, 1000);

    return () => {
      activeRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, []);

  // Fetch today's challenge from API
  const fetchDailyChallenge = async () => {
    try {
      const response = await fetch("/api/game/daily");
      if (!activeRef.current) return;

      if (response.ok) {
        const data = await response.json();
        setChallengeData(data);
        
        // Check if user already played today's challenge
        const localStatus = localStorage.getItem(`crossteam_daily_challenge_${data.date}`);
        if (localStatus) {
          const parsed = JSON.parse(localStatus);
          setAttemptResult(parsed.result);
          setSecondsSpent(parsed.secondsSpent || 0);
          setSelectedOptionId(parsed.selectedOptionId);
          setRevealMode(true);
          setGameStatus("COMPLETED");
        } else {
          setGameStatus("READY");
        }
      } else {
        setGameStatus("ERROR");
      }
    } catch (err) {
      console.error("Failed to load daily challenge:", err);
      setGameStatus("ERROR");
    }
  };

  // Timer loop for active play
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
  }, [gameStatus, revealMode]);

  // Daily countdown timer calculation
  const updateCountdown = () => {
    const now = new Date();
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0); // Next midnight

    const diffMs = tomorrow.getTime() - now.getTime();
    if (diffMs <= 0) {
      setTimeToNext("00:00:00");
      // Optionally trigger reload to fetch next day
      return;
    }

    const hours = String(Math.floor(diffMs / (1000 * 60 * 60))).padStart(2, "0");
    const minutes = String(Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))).padStart(2, "0");
    const seconds = String(Math.floor((diffMs % (1000 * 60)) / 1000)).padStart(2, "0");

    setTimeToNext(`${hours}:${minutes}:${seconds}`);
  };

  // Start the challenge
  const startChallenge = () => {
    setTimerSeconds(30);
    setSelectedOptionId(null);
    setRevealMode(false);
    setAttemptResult(null);
    setGameStatus("PLAYING");
    logEvent("DAILY_CHALLENGE_START", { date: challengeData?.date }, user);
  };

  // Handle Timeout
  const handleTimeout = () => {
    saveAttempt("TIMEOUT", null, 30);
  };

  // Handle Option Click
  const handleOptionClick = (option) => {
    if (revealMode || gameStatus !== "PLAYING") return;

    const isCorrect = option.id === challengeData.correctAnswer.id;
    const timeSpent = 30 - timerSeconds;
    const result = isCorrect ? "CORRECT" : "INCORRECT";

    setSelectedOptionId(option.id);
    saveAttempt(result, option.id, timeSpent);
  };

  // Save progress locally and transition
  const saveAttempt = (result, optionId, timeSpent) => {
    setAttemptResult(result);
    setSecondsSpent(timeSpent);
    setRevealMode(true);

    const record = {
      completed: true,
      result: result,
      secondsSpent: timeSpent,
      selectedOptionId: optionId,
      date: challengeData.date
    };

    localStorage.setItem(`crossteam_daily_challenge_${challengeData.date}`, JSON.stringify(record));
    
    // Update daily stats/streaks
    updateDailyStats(result === "CORRECT");

    logEvent("DAILY_CHALLENGE_COMPLETE", {
      date: challengeData.date,
      result: result,
      secondsSpent: timeSpent
    }, user);

    // Transition to completed screen after a 2.5 second dramatic reveal delay
    setTimeout(() => {
      if (activeRef.current) {
        setGameStatus("COMPLETED");
      }
    }, 2500);
  };

  // Update streaks in localStorage
  const updateDailyStats = (isWon) => {
    const statsKey = "crossteam_daily_stats";
    let stats = {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
      lastPlayedDate: ""
    };

    const saved = localStorage.getItem(statsKey);
    if (saved) {
      try { stats = JSON.parse(saved); } catch (e) {}
    }

    // Check if yesterday was played to continue streak
    const todayStr = challengeData.date;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toLocaleDateString("en-CA");

    stats.played += 1;
    if (isWon) {
      stats.won += 1;
      if (stats.lastPlayedDate === yesterdayStr || stats.lastPlayedDate === "") {
        stats.currentStreak += 1;
      } else if (stats.lastPlayedDate !== todayStr) {
        stats.currentStreak = 1;
      }
      if (stats.currentStreak > stats.maxStreak) {
        stats.maxStreak = stats.currentStreak;
      }
    } else {
      stats.currentStreak = 0;
    }
    stats.lastPlayedDate = todayStr;

    localStorage.setItem(statsKey, JSON.stringify(stats));
  };

  const getStats = () => {
    const defaultStats = { played: 0, won: 0, currentStreak: 0, maxStreak: 0 };
    const saved = localStorage.getItem("crossteam_daily_stats");
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return defaultStats;
  };

  // Share Results Functionality
  const handleShare = () => {
    const stats = getStats();
    const resultEmoji = attemptResult === "CORRECT" ? "🟩" : attemptResult === "TIMEOUT" ? "🟥 (Time Out)" : "🟥";
    const timeInfo = attemptResult === "CORRECT" ? `⏱️ Time: ${secondsSpent}s` : "";
    
    const shareText = `⚽ CrossTeam Clash Daily Challenge #${challengeData.date}
📊 Result: ${resultEmoji} ${timeInfo}
🔥 Current Streak: ${stats.currentStreak} Days!

Play now if you trust your football knowledge:
${window.location.origin}/daily`;

    const copyText = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(shareText)
        .then(copyText)
        .catch(() => fallbackCopy(shareText));
    } else {
      fallbackCopy(shareText);
    }
  };

  const fallbackCopy = (text) => {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand("copy");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Copy failed", err);
    }
    document.body.removeChild(textArea);
  };

  const stats = getStats();
  const winRate = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;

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
        <div className="flex items-center gap-2 text-brand-secondary bg-brand-secondary/10 border border-brand-secondary/30 rounded-xl px-4 py-1.5 text-xs font-black tracking-widest uppercase shadow-sm">
          <Calendar className="w-4 h-4 text-brand-secondary animate-pulse" />
          <span>DAILY CHALLENGE</span>
        </div>
      </div>

      {gameStatus === "LOADING" && (
        <div className="flex-1 flex flex-col items-center justify-center py-16 gap-4">
          <div className="w-12 h-12 border-4 border-brand-secondary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-black text-brand-textMuted uppercase tracking-widest">
            Loading Today's Challenge...
          </p>
        </div>
      )}

      {gameStatus === "ERROR" && (
        <div className="glass-panel p-8 rounded-3xl border border-rose-500/20 text-center flex flex-col items-center gap-4 my-10 max-w-lg mx-auto">
          <AlertCircle className="w-12 h-12 text-rose-500" />
          <h2 className="text-xl font-black text-brand-light uppercase">Connection Error</h2>
          <p className="text-xs text-brand-textMuted leading-relaxed">
            Could not fetch today's challenge. Please make sure your server is running and try again.
          </p>
          <button
            onClick={fetchDailyChallenge}
            className="btn-neon-primary rounded-2xl py-3 px-6 text-xs font-black uppercase tracking-wider cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      )}

      {gameStatus === "READY" && challengeData && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 my-4 items-stretch">
          {/* Rules / Start panel */}
          <div className="glass-panel p-8 rounded-3xl border border-brand-secondary/30 flex flex-col justify-between gap-6 relative overflow-hidden bg-gradient-to-b from-brand-secondary/5 to-brand-dark/20 shadow-[0_0_40px_rgba(245,158,11,0.04)]">
            <div className="flex flex-col gap-4">
              <span className="text-[10px] text-brand-secondary font-black tracking-widest uppercase">DAILY CHALLENGE</span>
              <h1 className="text-3xl md:text-4xl font-black text-brand-light tracking-wide uppercase leading-tight">
                Daily Connection
              </h1>
              <p className="text-xs text-brand-textMuted leading-relaxed font-semibold">
                Solve the same player career connection connection puzzle as players all around the world today.
                You only have **one attempt**. If you make an incorrect guess or the time runs out, you lose!
              </p>
              
              <div className="flex flex-col gap-2 mt-2">
                <div className="flex items-center gap-2.5 text-xs text-brand-light font-bold">
                  <span className="w-5 h-5 flex items-center justify-center bg-brand-secondary/20 text-brand-secondary rounded-full font-mono text-[10px]">1</span>
                  <span>One Attempt Only</span>
                </div>
                <div className="flex items-center gap-2.5 text-xs text-brand-light font-bold">
                  <span className="w-5 h-5 flex items-center justify-center bg-brand-secondary/20 text-brand-secondary rounded-full font-mono text-[10px]">2</span>
                  <span>30 Seconds Timer Limit</span>
                </div>
                <div className="flex items-center gap-2.5 text-xs text-brand-light font-bold">
                  <span className="w-5 h-5 flex items-center justify-center bg-brand-secondary/20 text-brand-secondary rounded-full font-mono text-[10px]">3</span>
                  <span>Share your score and daily streak on social media!</span>
                </div>
              </div>
            </div>

            <button
              onClick={startChallenge}
              className="w-full bg-gradient-to-r from-brand-secondary to-amber-500 hover:from-brand-secondary/90 hover:to-amber-500/90 text-brand-dark rounded-2xl py-4 text-sm font-black uppercase tracking-widest transition-all duration-300 shadow-[0_4px_25px_rgba(245,158,11,0.25)] active:translate-y-[1px] flex items-center justify-center gap-2 cursor-pointer border-none"
            >
              <Sparkles className="w-4 h-4 fill-brand-dark/20 text-brand-dark animate-pulse" />
              Start Challenge
            </button>
          </div>

          {/* Stats panel */}
          <div className="glass-panel p-8 rounded-3xl border border-brand-border/40 flex flex-col justify-between gap-6 bg-brand-dark/20">
            <h3 className="text-xs font-black tracking-widest text-brand-textMuted uppercase">YOUR DAILY STATS</h3>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="glass-panel p-4 rounded-2xl border border-brand-border/20 text-center">
                <span className="text-[10px] text-brand-textMuted font-bold uppercase tracking-wider block mb-1">Played</span>
                <span className="text-3xl font-black text-brand-light font-mono">{stats.played}</span>
              </div>
              <div className="glass-panel p-4 rounded-2xl border border-brand-border/20 text-center">
                <span className="text-[10px] text-brand-textMuted font-bold uppercase tracking-wider block mb-1">Win Rate %</span>
                <span className="text-3xl font-black text-brand-secondary font-mono">{winRate}%</span>
              </div>
              <div className="glass-panel p-4 rounded-2xl border border-brand-border/20 text-center">
                <span className="text-[10px] text-brand-textMuted font-bold uppercase tracking-wider block mb-1">Active Streak</span>
                <span className="text-3xl font-black text-brand-light font-mono flex items-center justify-center gap-1">
                  🔥 {stats.currentStreak}
                </span>
              </div>
              <div className="glass-panel p-4 rounded-2xl border border-brand-border/20 text-center">
                <span className="text-[10px] text-brand-textMuted font-bold uppercase tracking-wider block mb-1">Best Streak</span>
                <span className="text-3xl font-black text-brand-secondary font-mono">🏆 {stats.maxStreak}</span>
              </div>
            </div>

            <div className="text-[10px] text-brand-textMuted font-semibold text-center border-t border-brand-border/20 pt-4 flex items-center justify-center gap-1.5 uppercase">
              <Clock className="w-3.5 h-3.5" />
              Time until next challenge: <span className="font-mono text-brand-light font-black">{timeToNext}</span>
            </div>
          </div>
        </div>
      )}

      {gameStatus === "PLAYING" && challengeData && (
        <div className="flex flex-col gap-6 items-center my-4">
          {/* Top Panel with Timer */}
          <div className="w-full flex justify-between items-center glass-panel px-6 py-4 rounded-2xl border border-brand-border/40">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-brand-secondary" />
              <span className="text-xs font-black text-brand-textMuted uppercase tracking-wider">CHALLENGE TIMER</span>
            </div>
            <div className={`text-xl font-black font-mono transition-colors duration-300 ${timerSeconds <= 10 ? "text-rose-500 animate-pulse" : "text-brand-secondary"}`}>
              {timerSeconds}s
            </div>
          </div>

          {/* Core Question Layout */}
          <div className="w-full flex flex-col md:flex-row items-center justify-center gap-8 my-2">
            {/* Team 1 */}
            <div className="flex-1 w-full glass-panel p-6 rounded-3xl border border-brand-primary/20 hover:border-brand-primary/40 transition-all text-center flex flex-col items-center gap-4 relative overflow-hidden min-h-[160px] justify-center bg-gradient-to-b from-brand-primary/5 to-transparent">
              <span className="text-[9px] font-black tracking-widest text-brand-primary uppercase bg-brand-primary/10 border border-brand-primary/20 rounded-full px-3 py-1">CLUB A</span>
              <h2 className="text-xl md:text-2xl font-black text-brand-light uppercase tracking-wide px-2 leading-snug">
                {challengeData.team1.name}
              </h2>
              <span className="text-[10px] font-bold text-brand-textMuted uppercase tracking-widest">{challengeData.team1.league}</span>
            </div>

            {/* PLUS / VS Element */}
            <div className="w-12 h-12 flex items-center justify-center rounded-full bg-brand-secondary/15 border border-brand-secondary/40 text-brand-secondary text-sm font-black shadow-[0_0_20px_rgba(245,158,11,0.15)] animate-pulse shrink-0">
              AND
            </div>

            {/* Team 2 */}
            <div className="flex-1 w-full glass-panel p-6 rounded-3xl border border-brand-primary/20 hover:border-brand-primary/40 transition-all text-center flex flex-col items-center gap-4 relative overflow-hidden min-h-[160px] justify-center bg-gradient-to-b from-brand-primary/5 to-transparent">
              <span className="text-[9px] font-black tracking-widest text-brand-primary uppercase bg-brand-primary/10 border border-brand-primary/20 rounded-full px-3 py-1">CLUB B</span>
              <h2 className="text-xl md:text-2xl font-black text-brand-light uppercase tracking-wide px-2 leading-snug">
                {challengeData.team2.name}
              </h2>
              <span className="text-[10px] font-bold text-brand-textMuted uppercase tracking-widest">{challengeData.team2.league}</span>
            </div>
          </div>

          <p className="text-xs text-brand-textMuted uppercase tracking-widest font-black text-center mt-2">
            Which player has played for both clubs?
          </p>

          {/* Multiple Choice Options */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            {challengeData.options.map((option) => {
              const isSelected = selectedOptionId === option.id;
              const isCorrectAnswer = option.id === challengeData.correctAnswer.id;
              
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
                    <span className="text-[10px] text-brand-textMuted uppercase font-semibold">
                      {option.position} | {option.country}
                    </span>
                  </div>
                  {statusIcon}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {gameStatus === "COMPLETED" && challengeData && (
        <div className="flex flex-col gap-6 my-2">
          {/* Result Banner Card */}
          <div className={`glass-panel p-8 rounded-3xl border text-center flex flex-col items-center gap-4 relative overflow-hidden bg-gradient-to-b ${
            attemptResult === "CORRECT" 
              ? "from-emerald-500/15 to-transparent border-emerald-500/30 shadow-[0_0_40px_rgba(16,185,129,0.05)]" 
              : "from-rose-500/15 to-transparent border-rose-500/30 shadow-[0_0_40px_rgba(244,63,94,0.05)]"
          }`}>
            {attemptResult === "CORRECT" ? (
              <>
                <div className="p-4 bg-emerald-500/15 text-emerald-400 rounded-full animate-bounce">
                  <Award className="w-10 h-10" />
                </div>
                <span className="text-[10px] text-emerald-400 font-black tracking-widest uppercase">DAILY CHALLENGE COMPLETED</span>
                <h2 className="text-3xl font-black text-brand-light tracking-wide uppercase">Congratulations! Correct Guess</h2>
                <p className="text-xs text-brand-textMuted max-w-md mx-auto leading-relaxed font-semibold">
                  You successfully guessed today's connection! 
                  Correct answer: **{challengeData.correctAnswer.name}** (solved in {secondsSpent} seconds).
                </p>
              </>
            ) : (
              <>
                <div className="p-4 bg-rose-500/15 text-rose-400 rounded-full">
                  <XCircle className="w-10 h-10" />
                </div>
                <span className="text-[10px] text-rose-400 font-black tracking-widest uppercase">DAILY CHALLENGE COMPLETED</span>
                <h2 className="text-3xl font-black text-brand-light tracking-wide uppercase">You Lost Today!</h2>
                <p className="text-xs text-brand-textMuted max-w-md mx-auto leading-relaxed font-semibold">
                  Unfortunately you failed today's guess or the timer ran out. 
                  The correct answer was **{challengeData.correctAnswer.name}**. Try again tomorrow!
                </p>
              </>
            )}

            {/* Sharing & Countdown Section */}
            <div className="w-full max-w-sm mt-4 flex flex-col sm:flex-row gap-4 items-center">
              <button
                onClick={handleShare}
                className={`flex-1 w-full rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer border-none ${
                  copied 
                    ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.3)]" 
                    : "bg-brand-secondary text-brand-dark hover:scale-[1.03] shadow-[0_4px_20px_rgba(245,158,11,0.2)] active:scale-[0.98]"
                }`}
              >
                {copied ? (
                  <>Score Copied! ✓</>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    Share Result
                  </>
                )}
              </button>
              
              <div className="flex-1 w-full glass-panel py-2 px-4 rounded-2xl border border-brand-border/40 text-center flex flex-col justify-center gap-0.5">
                <span className="text-[9px] text-brand-textMuted font-bold uppercase tracking-wider">TIME TO NEXT CHALLENGE</span>
                <span className="text-base font-black font-mono text-brand-light">{timeToNext}</span>
              </div>
            </div>
          </div>

          {/* Reveal All Matching Players Panel */}
          {challengeData.commonPlayersDetails && challengeData.commonPlayersDetails.length > 0 && (
            <div className="glass-panel p-6 rounded-3xl border border-brand-border/40 flex flex-col gap-4 bg-brand-dark/10">
              <div className="flex items-center gap-2 pb-2 border-b border-brand-border/20">
                <TrendingUp className="w-4.5 h-4.5 text-brand-secondary" />
                <h3 className="text-xs font-black tracking-widest text-brand-light uppercase">
                  All Possible Correct Answers ({challengeData.commonPlayersDetails.length})
                </h3>
              </div>
              <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-wider">
                All players in our database who played for both {challengeData.team1.name} and {challengeData.team2.name}:
              </p>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {challengeData.commonPlayersDetails.map((player) => (
                  <div 
                    key={player.id} 
                    className={`flex flex-col p-3 rounded-xl border text-left ${
                      player.id === challengeData.correctAnswer.id 
                        ? "bg-brand-secondary/5 border-brand-secondary/30 text-brand-secondary" 
                        : "bg-brand-dark/20 border-brand-border/20 text-brand-light"
                    }`}
                  >
                    <span className="font-bold text-xs">{player.name}</span>
                    <span className="text-[9px] text-brand-textMuted uppercase font-semibold">
                      {player.position} | {player.country}
                    </span>
                    {player.market_value > 0 && (
                      <span className="text-[8px] text-brand-textMuted mt-1 font-mono uppercase">
                        Value: {(player.market_value / 1000000).toFixed(1)}M €
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick mini-stats display */}
          <div className="flex flex-row justify-center gap-6 text-[10px] text-brand-textMuted uppercase font-black tracking-wider py-4 mt-2">
            <span>Played: {stats.played}</span>
            <span>Won: {stats.won}</span>
            <span>Streak: {stats.currentStreak} Days</span>
          </div>
        </div>
      )}
    </div>
  );
}
