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
  Copy,
  Star,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  CalendarDays,
  History,
} from "lucide-react";
import { logEvent } from "../utils/analytics";
import { playCorrect, playWrong, playTimeout, playLevelUp } from "../utils/sounds";
import { getActiveSportConfig, withSport, sportKey } from "../config/sport";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

export default function DailyChallenge({ user, isGuestSession, selfName, setUser, onBack }) {
  const sportCfg = getActiveSportConfig();
  const [activeTab, setActiveTab] = useState("TODAY"); // 'TODAY' or 'ARCHIVE'
  const [gameStatus, setGameStatus] = useState("LOADING"); // 'LOADING', 'READY', 'PLAYING', 'COMPLETED'
  const [challengeData, setChallengeData] = useState(null);
  const [timerSeconds, setTimerSeconds] = useState(30);
  const [selectedOptionId, setSelectedOptionId] = useState(null);
  const [revealMode, setRevealMode] = useState(false);
  const [attemptResult, setAttemptResult] = useState(null); // 'CORRECT', 'INCORRECT', 'TIMEOUT'
  const [secondsSpent, setSecondsSpent] = useState(0);

  const todayActualStr = new Date().toLocaleDateString("en-CA");

  // Archive Calendar view state
  const [archiveYear, setArchiveYear] = useState(() => new Date().getFullYear());
  const [archiveMonth, setArchiveMonth] = useState(() => new Date().getMonth()); // 0-11

  // Helper to generate isolated localStorage key per user/guest session (and per sport)
  const getDailyStorageKey = (dateStr) => {
    if (isGuestSession) {
      const name = selfName || "anonymous_guest";
      return sportKey(`crossteam_daily_challenge_${dateStr}_guest_${name}`);
    }
    const userId = user?.id || "anonymous_user";
    return sportKey(`crossteam_daily_challenge_${dateStr}_user_${userId}`);
  };

  const getStatsKey = () => {
    if (isGuestSession) {
      const name = selfName || "anonymous_guest";
      return sportKey(`crossteam_clash_daily_stats_guest_${name}`);
    }
    const userId = user?.id || "anonymous_user";
    return sportKey(`crossteam_clash_daily_stats_user_${userId}`);
  };
  const [copied, setCopied] = useState(false);
  const [dailyXPResult, setDailyXPResult] = useState(null);
  const [serverAttempts, setServerAttempts] = useState({}); // { "YYYY-MM-DD": { result, secondsSpent, selectedOptionId } }

  // Time remaining to next daily challenge (midnight)
  const [timeToNext, setTimeToNext] = useState("");

  const timerRef = useRef(null);
  const countdownRef = useRef(null);
  const activeRef = useRef(false);

  // Fetch authenticated user's daily archive history from PostgreSQL
  async function fetchDailyHistory() {
    if (isGuestSession || !user) return;
    try {
      const res = await fetch(withSport("/api/game/daily/history"));
      if (res.ok && activeRef.current) {
        const data = await res.json();
        setServerAttempts(data.attempts || {});
      }
    } catch (err) {
      console.warn("Failed to sync daily history:", err);
    }
  }

  // Fetch challenge from API (for today or specific date)
  async function fetchDailyChallenge(targetDateStr = null) {
    try {
      setGameStatus("LOADING");
      setDailyXPResult(null);
      const url = withSport(targetDateStr ? `/api/game/daily?date=${targetDateStr}` : "/api/game/daily");
      const response = await fetch(url);
      if (!activeRef.current) return;

      if (response.ok) {
        const data = await response.json();
        setChallengeData(data);

        // Prefer server-recorded attempt (syncs across devices & prevents replay!)
        if (data.alreadyAttempted && data.attempt) {
          setAttemptResult(data.attempt.result);
          setSecondsSpent(data.attempt.secondsSpent || 0);
          setSelectedOptionId(data.attempt.selectedOptionId);
          setRevealMode(true);
          setGameStatus("COMPLETED");
          return;
        }

        // Guest fallback: check localStorage
        const localStatus = localStorage.getItem(getDailyStorageKey(data.date));
        if (localStatus && (isGuestSession || !user)) {
          const parsed = JSON.parse(localStatus);
          setAttemptResult(parsed.result);
          setSecondsSpent(parsed.secondsSpent || 0);
          setSelectedOptionId(parsed.selectedOptionId);
          setRevealMode(true);
          setGameStatus("COMPLETED");
        } else {
          setAttemptResult(null);
          setSelectedOptionId(null);
          setRevealMode(false);
          setGameStatus("READY");
        }
      } else {
        setGameStatus("ERROR");
      }
    } catch (err) {
      console.error("Failed to load daily challenge:", err);
      setGameStatus("ERROR");
    }
  }

  // Daily countdown timer calculation (declared before useEffect)
  function updateCountdown() {
    const now = new Date();
    const tomorrow = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0, 0, 0, 0
    ));

    const diffMs = tomorrow.getTime() - now.getTime();
    if (diffMs <= 0) {
      setTimeToNext("00:00:00");
      return;
    }

    const hours = String(Math.floor(diffMs / (1000 * 60 * 60))).padStart(2, "0");
    const minutes = String(Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))).padStart(2, "0");
    const seconds = String(Math.floor((diffMs % (1000 * 60)) / 1000)).padStart(2, "0");

    setTimeToNext(`${hours}:${minutes}:${seconds}`);
  }

  useEffect(() => {
    activeRef.current = true;
    setTimeout(() => {
      fetchDailyChallenge();
      fetchDailyHistory();
    }, 0);

    // Start countdown timer to midnight
    updateCountdown();
    countdownRef.current = setInterval(updateCountdown, 1000);

    return () => {
      activeRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, []);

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

  // (updateCountdown is now declared above, before useEffect)

  // Start the challenge
  const startChallenge = () => {
    setTimerSeconds(30);
    setSelectedOptionId(null);
    setRevealMode(false);
    setAttemptResult(null);
    setGameStatus("PLAYING");
    if (challengeData?.questionId) {
      fetch("/api/game/daily/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: challengeData.questionId }),
      }).catch((err) => console.warn("Daily start ping failed:", err));
    }
    logEvent("DAILY_CHALLENGE_START", { date: challengeData?.date }, user);
  };

  // Handle Timeout
  const handleTimeout = async () => {
    playTimeout();
    try {
      const res = await fetch('/api/game/verify-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: challengeData?.questionId,
          selectedOptionId: null
        })
      });
      if (res.status === 404) {
        // Server restarted or question expired — reload challenge cleanly without burning the player's attempt
        fetchDailyChallenge(challengeData?.date);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setChallengeData((prev) => ({
          ...prev,
          correctAnswer: data.correctAnswer,
          commonPlayersDetails: data.commonPlayersDetails || []
        }));
      }
    } catch (err) {
      console.error("Daily timeout verify error:", err);
    }
    if (challengeData?.date) {
      setServerAttempts((prev) => ({
        ...prev,
        [challengeData.date]: { result: "TIMEOUT", selectedOptionId: null, secondsSpent: 30 },
      }));
    }
    saveAttempt("TIMEOUT", null, 30);
  };

  // Handle Option Click
  const handleOptionClick = async (option) => {
    if (revealMode || gameStatus !== "PLAYING") return;

    setSelectedOptionId(option.id);
    let isCorrect = false;
    let serverData = null;

    try {
      const res = await fetch('/api/game/verify-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: challengeData?.questionId,
          selectedOptionId: option.id
        })
      });
      if (res.status === 404) {
        // Server restarted or question expired — reload challenge cleanly without marking as failed
        fetchDailyChallenge(challengeData?.date);
        return;
      }
      if (res.ok) {
        serverData = await res.json();
        isCorrect = serverData.isCorrect;
        setChallengeData((prev) => ({
          ...prev,
          correctAnswer: serverData.correctAnswer,
          commonPlayersDetails: serverData.commonPlayersDetails || []
        }));
      }
    } catch (err) {
      console.error("Daily option verify error:", err);
    }

    const timeSpent = typeof serverData?.secondsSpent === "number" ? serverData.secondsSpent : (30 - timerSeconds);
    const result = serverData?.result || (isCorrect ? "CORRECT" : "INCORRECT");

    if (challengeData?.date) {
      setServerAttempts((prev) => ({
        ...prev,
        [challengeData.date]: { result, selectedOptionId: option.id, secondsSpent: timeSpent },
      }));
    }

    if (result === "CORRECT") {
      playCorrect();
      if (serverData?.xpResult) {
        if (serverData.xpResult.leveledUp) {
          playLevelUp();
        }
        setDailyXPResult(serverData.xpResult);
        if (setUser) {
          setUser((prev) => prev ? { ...prev, xp: serverData.xpResult.newXP, level: serverData.xpResult.newLevel } : null);
        }
      }
    } else if (result === "TIMEOUT") {
      playTimeout();
    } else {
      playWrong();
    }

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

    localStorage.setItem(getDailyStorageKey(challengeData.date), JSON.stringify(record));
    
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
    const statsKey = getStatsKey();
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

    const todayActual = new Date().toLocaleDateString("en-CA");
    const isPlayingToday = challengeData?.date === todayActual;

    stats.played += 1;
    if (isWon) {
      stats.won += 1;
    }

    // Only update live consecutive streak if playing today's actual live challenge
    if (isPlayingToday) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toLocaleDateString("en-CA");

      if (isWon) {
        if (stats.lastPlayedDate === yesterdayStr || stats.lastPlayedDate === "") {
          stats.currentStreak += 1;
        } else if (stats.lastPlayedDate !== todayActual) {
          stats.currentStreak = 1;
        }
        if (stats.currentStreak > stats.maxStreak) {
          stats.maxStreak = stats.currentStreak;
        }
      } else {
        stats.currentStreak = 0;
      }
      stats.lastPlayedDate = todayActual;
    }

    localStorage.setItem(statsKey, JSON.stringify(stats));
  };

  const getStats = () => {
    const defaultStats = { played: 0, won: 0, currentStreak: 0, maxStreak: 0 };
    const saved = localStorage.getItem(getStatsKey());
    if (saved) {
      try { return JSON.parse(saved); } catch (_) { /* ignore parse errors */ }
    }
    return defaultStats;
  };

  // Generate and download/share a Canvas card image
  const handleShare = async () => {
    const stats = getStats();
    const resultEmoji = attemptResult === "CORRECT" ? "✅" : "❌";
    const timeInfo = attemptResult === "CORRECT" ? `${secondsSpent}s` : "—";

    // Canvas share card (480 x 280)
    const W = 480, H = 280;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0d1117");
    bg.addColorStop(1, "#0f2419");
    ctx.fillStyle = bg;
    ctx.roundRect(0, 0, W, H, 20);
    ctx.fill();

    // Accent border
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = 2;
    ctx.roundRect(1, 1, W - 2, H - 2, 20);
    ctx.stroke();

    // Title
    ctx.fillStyle = "#10b981";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sportCfg.daily.shareCanvasTitle, W / 2, 36);

    // Date
    ctx.fillStyle = "#6b7280";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillText(challengeData?.date || "", W / 2, 56);

    // Divider
    ctx.strokeStyle = "#1f4028";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(30, 68);
    ctx.lineTo(W - 30, 68);
    ctx.stroke();

    // Team matchup
    const t1 = challengeData?.team1?.name || "Team A";
    const t2 = challengeData?.team2?.name || "Team B";
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px system-ui, sans-serif";
    ctx.textAlign = "center";

    // Truncate long names
    const truncate = (str) => str.length > 18 ? str.slice(0, 16) + "…" : str;
    ctx.fillText(truncate(t1), W / 2 - 80, 108);
    ctx.fillStyle = "#10b981";
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.fillText("⚡", W / 2, 108);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px system-ui, sans-serif";
    ctx.fillText(truncate(t2), W / 2 + 80, 108);

    // Result
    ctx.font = "bold 36px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(resultEmoji, W / 2, 160);

    ctx.fillStyle = attemptResult === "CORRECT" ? "#10b981" : "#ef4444";
    ctx.font = "bold 14px system-ui, sans-serif";
    const resultLabel = attemptResult === "CORRECT" ? `Correct! in ${timeInfo}` : attemptResult === "TIMEOUT" ? "Time Out!" : "Wrong!";
    ctx.fillText(resultLabel, W / 2, 185);

    // Streak
    ctx.fillStyle = "#f59e0b";
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.fillText(`🔥 ${stats.currentStreak} day streak`, W / 2, 210);

    // Footer
    ctx.fillStyle = "#374151";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillText(window.location.hostname, W / 2, 250);

    // Try to copy image to clipboard, fallback to text
    try {
      canvas.toBlob(async (blob) => {
        if (!blob) throw new Error("Canvas blob failed");
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob }),
          ]);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        } catch {
          // Fallback: download image
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `crossteam-daily-${challengeData?.date}.png`;
          a.click();
          URL.revokeObjectURL(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        }
      }, "image/png");
    } catch (err) {
      console.error("Share card generation failed:", err);
    }
  };

  const handleTweet = () => {
    const stats = getStats();
    const resultEmoji = attemptResult === "CORRECT" ? "🟩" : attemptResult === "TIMEOUT" ? "🟥" : "🟥";
    const timeInfo = attemptResult === "CORRECT" ? `in ${secondsSpent}s ⏱️` : "";
    const text = `${sportCfg.daily.shareTweetPrefix} ${challengeData?.date}\n${resultEmoji} ${timeInfo}\n🔥 ${stats.currentStreak} day streak\n\nPlay: ${window.location.origin}${sportCfg.daily.shareUrlPath}`;
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, "_blank");
  };


  const currentYear = new Date().getFullYear();
  const YEARS = [currentYear - 1, currentYear];

  const handlePrevMonth = () => {
    if (archiveMonth === 0) {
      if (archiveYear > YEARS[0]) {
        setArchiveYear(archiveYear - 1);
        setArchiveMonth(11);
      }
    } else {
      setArchiveMonth(archiveMonth - 1);
    }
  };

  const handleNextMonth = () => {
    const now = new Date();
    const isCurrentMonth = archiveYear === now.getFullYear() && archiveMonth >= now.getMonth();
    if (isCurrentMonth) return;

    if (archiveMonth === 11) {
      if (archiveYear < YEARS[YEARS.length - 1]) {
        setArchiveYear(archiveYear + 1);
        setArchiveMonth(0);
      }
    } else {
      setArchiveMonth(archiveMonth + 1);
    }
  };

  const now = new Date();
  const isNextMonthDisabled = archiveYear === now.getFullYear() && archiveMonth >= now.getMonth();
  const daysInMonth = new Date(archiveYear, archiveMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(archiveYear, archiveMonth, 1).getDay(); // 0 = Sun

  const stats = getStats();
  const winRate = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;

  return (
    <div className="flex-1 w-full max-w-4xl mx-auto flex flex-col justify-start py-6 px-4 animate-scale-in">
      {/* Top Header & Mode Toggle */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 mb-6">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-textMuted hover:text-brand-light transition-colors py-2 px-3.5 glass-panel rounded-xl border border-brand-border/40 cursor-pointer self-start sm:self-auto"
        >
          <ArrowLeft className="w-4.5 h-4.5" /> Back to Menu
        </button>

        {/* Wordle-style Tab Switcher */}
        <div className="flex items-center bg-brand-dark/70 p-1 rounded-2xl border border-brand-border/50 shadow-inner">
          <button
            onClick={() => {
              setActiveTab("TODAY");
              if (challengeData?.date !== todayActualStr) {
                fetchDailyChallenge(todayActualStr);
              }
            }}
            className={`px-3.5 py-1.5 text-xs font-black uppercase rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === "TODAY" && challengeData?.date === todayActualStr
                ? "bg-brand-secondary text-brand-dark shadow-sm"
                : "text-brand-textMuted hover:text-brand-light"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Today's Daily
          </button>
          <button
            onClick={() => setActiveTab("ARCHIVE")}
            className={`px-3.5 py-1.5 text-xs font-black uppercase rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === "ARCHIVE"
                ? "bg-brand-secondary text-brand-dark shadow-sm"
                : "text-brand-textMuted hover:text-brand-light"
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Archive
          </button>
        </div>
      </div>

      {/* ─── ARCHIVE / CALENDAR VIEW ──────────────── */}
      {activeTab === "ARCHIVE" ? (
        <div className="glass-panel p-6 sm:p-10 rounded-3xl border border-brand-border/50 max-w-2xl w-full mx-auto flex flex-col gap-6 shadow-2xl animate-scale-in my-2">
          {/* Header Title with 2x2 Grid Icon */}
          <div className="flex items-start gap-4">
           
            <div>
              <h2 className="text-2xl sm:text-3xl font-black text-brand-light tracking-wide uppercase">
                Daily Challenge Archive
              </h2>
              <p className="text-xs sm:text-sm text-brand-textMuted font-semibold mt-0.5">
                Play past connection puzzles. Pick any day from the calendar.
              </p>
            </div>
          </div>

          {/* Month / Year Navigator */}
          <div className="flex items-center justify-between sm:justify-center gap-4 sm:gap-6 border-y border-brand-border/30 py-4 my-1">
            <button
              onClick={handlePrevMonth}
              className="p-2 sm:p-2.5 rounded-full border border-brand-border/60 bg-brand-dark/60 text-brand-textMuted hover:text-brand-light hover:border-brand-primary transition-all cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex flex-col items-start gap-1">
                <label className="text-[9px] font-black tracking-widest text-brand-textMuted uppercase">Month</label>
                <select
                  value={archiveMonth}
                  onChange={(e) => setArchiveMonth(parseInt(e.target.value, 10))}
                  className="bg-brand-dark/90 border border-brand-border/80 text-brand-light rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none focus:border-brand-primary cursor-pointer"
                >
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m} value={idx}>{m}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col items-start gap-1">
                <label className="text-[9px] font-black tracking-widest text-brand-textMuted uppercase">Year</label>
                <select
                  value={archiveYear}
                  onChange={(e) => setArchiveYear(parseInt(e.target.value, 10))}
                  className="bg-brand-dark/90 border border-brand-border/80 text-brand-light rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none focus:border-brand-primary cursor-pointer"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            </div>

            <button
              onClick={handleNextMonth}
              disabled={isNextMonthDisabled}
              className="p-2 sm:p-2.5 rounded-full border border-brand-border/60 bg-brand-dark/60 text-brand-textMuted hover:text-brand-light hover:border-brand-primary transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
              title="Next Month"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Calendar Weekdays Row (S M T W T F S) */}
          <div className="grid grid-cols-7 text-center font-black text-xs text-brand-textMuted uppercase tracking-wider pb-2 border-b border-brand-border/40">
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-y-5 gap-x-2 text-center items-center my-2">
            {/* Empty spacers for days before day 1 */}
            {Array.from({ length: firstDayOfWeek }).map((_, i) => (
              <div key={`spacer-${i}`} className="w-10 h-10 sm:w-12 sm:h-12 mx-auto" />
            ))}

            {/* Days in Month */}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const dayNum = i + 1;
              const dateStr = `${archiveYear}-${String(archiveMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
              const isFuture = dateStr > todayActualStr;
              const isToday = dateStr === todayActualStr;

              let status = serverAttempts[dateStr]?.result || null;
              if (!status) {
                const localSaved = localStorage.getItem(getDailyStorageKey(dateStr));
                if (localSaved) {
                  try { status = JSON.parse(localSaved).result; } catch (e) {}
                }
              }

              if (isFuture) {
                return (
                  <div key={dateStr} className="flex flex-col items-center justify-center">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center opacity-30">
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-600 block" />
                    </div>
                    <span className="text-[11px] font-bold text-slate-600 mt-1">{dayNum}</span>
                  </div>
                );
              }

              return (
                <div key={dateStr} className="flex flex-col items-center justify-center">
                  <button
                    onClick={() => {
                      fetchDailyChallenge(dateStr);
                      setActiveTab("TODAY");
                    }}
                    className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center transition-all duration-150 cursor-pointer shadow-sm relative ${
                      status === "CORRECT"
                        ? "bg-emerald-500/25 border-2 border-emerald-500 text-emerald-400 hover:scale-105"
                        : status === "INCORRECT" || status === "TIMEOUT"
                        ? "bg-rose-500/25 border-2 border-rose-500 text-rose-400 hover:scale-105"
                        : isToday
                        ? "bg-amber-400/15 border-2 border-amber-400 text-amber-400 hover:scale-105 ring-2 ring-amber-400/30"
                        : "bg-brand-dark/70 border border-brand-border/70 text-slate-350 hover:border-brand-primary hover:bg-brand-primary/10 hover:text-white hover:scale-105"
                    }`}
                    title={
                      status === "CORRECT"
                        ? `Solved! (${dateStr})`
                        : status
                        ? `Attempted (${dateStr})`
                        : `Play challenge for ${dateStr}`
                    }
                  >
                    {status === "CORRECT" ? (
                      <Check className="w-5 h-5 sm:w-6 sm:h-6 stroke-[3]" />
                    ) : status === "INCORRECT" || status === "TIMEOUT" ? (
                      <X className="w-5 h-5 stroke-[2.5]" />
                    ) : isToday ? (
                      <Sparkles className="w-4 h-4 fill-amber-400/20 text-amber-400 animate-pulse" />
                    ) : null}
                  </button>
                  <span className={`text-[11px] font-black mt-1 ${isToday ? "text-amber-400 font-extrabold" : "text-slate-400"}`}>
                    {dayNum}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Calendar Legend */}
          <div className="flex flex-wrap items-center justify-center gap-4 pt-4 border-t border-brand-border/30 text-[10px] uppercase font-bold text-brand-textMuted">
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-md bg-emerald-500/30 border border-emerald-500 flex items-center justify-center text-emerald-400 text-[9px] font-black">✓</span>
              <span>Solved</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-md bg-rose-500/30 border border-rose-500 flex items-center justify-center text-rose-400 text-[9px] font-black">✗</span>
              <span>Missed</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-md bg-amber-400/30 border border-amber-400" />
              <span>Today</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-md bg-brand-dark border border-brand-border" />
              <span>Unplayed</span>
            </div>
          </div>
        </div>
      ) : (
        /* ─── ACTIVE DAILY GAME VIEW ─────────────────────────────────────── */
        <>
          {/* Active Archive Banner if playing a past date */}
          {challengeData?.date && challengeData.date !== todayActualStr && (
            <div className="mb-6 p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-center justify-between text-xs font-bold text-amber-300 animate-scale-in shadow-sm">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-amber-400" />
                <span>Playing Historical Archive: <strong>{challengeData.date}</strong></span>
              </div>
              <button
                onClick={() => setActiveTab("ARCHIVE")}
                className="bg-amber-500/20 hover:bg-amber-500/30 px-3 py-1 rounded-xl text-[11px] font-black uppercase tracking-wider text-amber-300 transition-all cursor-pointer border-none"
              >
                Back to Calendar
              </button>
            </div>
          )}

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
              <span className="text-[9px] font-black tracking-widest text-brand-primary uppercase bg-brand-primary/10 border border-brand-primary/20 rounded-full px-3 py-1">{sportCfg.daily.teamALabel}</span>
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
              <span className="text-[9px] font-black tracking-widest text-brand-primary uppercase bg-brand-primary/10 border border-brand-primary/20 rounded-full px-3 py-1">{sportCfg.daily.teamBLabel}</span>
              <h2 className="text-xl md:text-2xl font-black text-brand-light uppercase tracking-wide px-2 leading-snug">
                {challengeData.team2.name}
              </h2>
              <span className="text-[10px] font-bold text-brand-textMuted uppercase tracking-widest">{challengeData.team2.league}</span>
            </div>
          </div>

          <p className="text-xs text-brand-textMuted uppercase tracking-widest font-black text-center mt-2">
            {sportCfg.daily.questionPrompt}
          </p>

          {/* Multiple Choice Options */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            {challengeData.options.map((option) => {
              const isSelected = selectedOptionId === option.id;
              const isCorrectAnswer = challengeData.correctAnswer ? option.id === challengeData.correctAnswer.id : false;
              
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
                      {[option.position, option.country].filter(Boolean).join(" | ")}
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
                  Correct answer: **{challengeData.correctAnswer?.name || "..."}** (solved in {secondsSpent} seconds).
                </p>

                {/* XP Progress Bar on Daily Challenge Success */}
                {!isGuestSession && user && dailyXPResult && (
                  <div className="w-full max-w-md bg-brand-dark/40 border border-brand-border/30 p-5 rounded-2xl flex flex-col gap-3 mt-4 text-left animate-scale-in">
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] uppercase font-black tracking-widest text-brand-textMuted flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
                        Daily Challenge XP
                      </span>
                      <span className="text-sm font-black text-emerald-450">
                        +{dailyXPResult.xpAwarded} XP
                      </span>
                    </div>

                    {/* Level indicators */}
                    <div className="flex justify-between items-center text-xs font-bold text-brand-light mt-1">
                      <span>Level {dailyXPResult.oldLevel}</span>
                      {dailyXPResult.leveledUp && (
                        <span className="text-amber-400 animate-bounce flex items-center gap-1">
                          🎉 LEVEL UP! → Level {dailyXPResult.newLevel}
                        </span>
                      )}
                      <span>Level {dailyXPResult.leveledUp ? dailyXPResult.newLevel : dailyXPResult.oldLevel + 1}</span>
                    </div>

                    {/* Progress Bar Container */}
                    <div className="w-full bg-brand-dark/60 h-3 rounded-full overflow-hidden border border-brand-border/40 p-0.5 relative">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-1000 shadow-[0_0_12px_rgba(16,185,129,0.3)]"
                        style={{
                          width: `${dailyXPResult.newXP % 100}%`
                        }}
                      />
                    </div>
                    
                    <p className="text-[9px] text-brand-textMuted font-bold text-center mt-0.5">
                      {dailyXPResult.newXP % 100}/100 XP to next level
                    </p>
                  </div>
                )}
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
                  The correct answer was **{challengeData.correctAnswer?.name || "..."}**. Try again tomorrow!
                </p>
              </>
            )}

            {/* Sharing & Countdown Section */}
            <div className="w-full max-w-sm mt-4 flex flex-col sm:flex-row gap-3 items-center">
              <button
                onClick={handleShare}
                className={`flex-1 w-full rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer border-none ${
                  copied 
                    ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.3)]" 
                    : "bg-brand-secondary text-brand-dark hover:scale-[1.03] shadow-[0_4px_20px_rgba(245,158,11,0.2)] active:scale-[0.98]"
                }`}
              >
                {copied ? (
                  <>Card Saved! ✓</>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Share Card
                  </>
                )}
              </button>

              <button
                onClick={handleTweet}
                className="flex-1 w-full rounded-2xl py-3.5 text-xs font-black uppercase tracking-widest transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer bg-[#1DA1F2]/90 hover:bg-[#1DA1F2] text-white hover:scale-[1.03] active:scale-[0.98] shadow-[0_4px_20px_rgba(29,161,242,0.2)]"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.935 9.935 0 0024 4.59z"/>
                </svg>
                Tweet
              </button>
            </div>

            <div className="flex-1 w-full glass-panel py-2 px-4 rounded-2xl border border-brand-border/40 text-center flex flex-col justify-center gap-0.5 max-w-sm">
              <span className="text-[9px] text-brand-textMuted font-bold uppercase tracking-wider">TIME TO NEXT CHALLENGE</span>
              <span className="text-base font-black font-mono text-brand-light">{timeToNext}</span>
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
                      challengeData.correctAnswer && player.id === challengeData.correctAnswer.id 
                        ? "bg-brand-secondary/5 border-brand-secondary/30 text-brand-secondary" 
                        : "bg-brand-dark/20 border-brand-border/20 text-brand-light"
                    }`}
                  >
                    <span className="font-bold text-xs">{player.name}</span>
                    <span className="text-[9px] text-brand-textMuted uppercase font-semibold">
                      {[player.position, player.country].filter(Boolean).join(" | ")}
                    </span>
                    {sportCfg.showMarketValue && player.market_value > 0 && (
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
      </>
    )}
  </div>
);
}
