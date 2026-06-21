import React, { useEffect, useRef, useState } from "react";
import { Shield, Trophy, User, Settings, LogOut, ChevronDown, UserPlus } from "lucide-react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import MainMenu from "./screens/MainMenu";
import GameArena from "./screens/GameArena";
import AuthScreen from "./screens/AuthScreen";
import LeaderboardScreen from "./screens/LeaderboardScreen";
import SinglePlayer from "./screens/SinglePlayer";
import useArenaSocket from "./hooks/useArenaSocket";
import ProfileDetail from "./components/profileDetail";
import AnalyticsDashboard from "./components/admin/AnalyticsDashboard";
import { logEvent } from "./utils/analytics";
import "./App.css";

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

export default function App() {
  const {
    isConnected,
    selfName,
    selfSocketId,
    screen,
    setScreen,
    isSearching,
    isSearchingRanked,
    onlineCount,
    allPlayers,
    allTeams,
    players,
    pendingTeams,
    gameState,
    timerSeconds,
    lobbyTimerSeconds,
    roundResult,
    logs,
    skipVotes,
    matchWinner,
    toast,
    rematchVotes,
    isRematchRejected,
    startMatchmaking,
    cancelMatchmaking,
    startRankedMatchmaking,
    cancelRankedMatchmaking,
    leaveArena,
    requestRematch,
    submitTeam,
    setName,
    submitGuess,
    skipRound,
    isSelfLocked,
    // Auth variables
    user,
    setUser,
    authLoading,
    isGuestSession,
    loginUser,
    loginAsGuest,
    logoutUser,
    // Custom Lobby hooks
    isCustomRoom,
    customRoomCode,
    customSettings,
    createCustomRoom,
    joinCustomRoom,
    setCustomRoomCode,
  } = useArenaSocket();

  const navigate = useNavigate();
  const location = useLocation();

  const [nameInput, setNameInput] = useState(selfName);
  const [isEditingName, setIsEditingName] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);

  useEffect(() => {
    setNameInput(selfName);
  }, [selfName]);

  useEffect(() => {
    setShowAnalytics(false);
  }, [screen]);

  useEffect(() => {
    if (!authLoading) {
      logEvent("VISIT", { path: window.location.pathname }, user);
    }
  }, [authLoading, user]);

  const handleSaveName = (e) => {
    e.preventDefault();
    if (nameInput.trim()) {
      setName(nameInput.trim());
      setIsEditingName(false);
    }
  };

  const handleLogoClick = () => {
    if (screen === "AUTH") return;
    if (screen === "ARENA") {
      const confirmLeave = window.confirm("Are you sure you want to exit the game arena? Your current match progress will be lost.");
      if (!confirmLeave) return;
      leaveArena();
    } else {
      setScreen("MENU");
    }
  };


  // 1. Two-way bridge: Socket screen state change triggers URL navigation
  useEffect(() => {
    if (authLoading) return;

    const path = location.pathname;
    if (screen === "AUTH") {
      if (path !== "/auth") navigate("/auth", { replace: true });
    } else if (screen === "MENU") {
      if (path !== "/menu") navigate("/menu");
    } else if (screen === "LEADERBOARD") {
      if (path !== "/leaderboard") navigate("/leaderboard");
    } else if (screen === "PROFILE") {
      if (path !== "/profile") navigate("/profile");
    } else if (screen === "SINGLEPLAYER") {
      if (path !== "/singleplayer") navigate("/singleplayer");
    } else if (screen === "ARENA") {
      if (path !== "/arena") navigate("/arena");
    }
  }, [screen, authLoading]);

  // 2. Two-way bridge: URL path change triggers Socket screen state change & Route Protection
  useEffect(() => {
    if (authLoading) return;

    const path = location.pathname;

    // A. Unauthenticated Route Protection
    if (!user && !isGuestSession) {
      if (path !== "/auth") {
        setScreen("AUTH");
      }
      return;
    }

    // B. Authenticated Route Protection & State Sync
    if (path === "/auth") {
      setScreen("MENU");
    } else if (path === "/menu") {
      setScreen("MENU");
    } else if (path === "/leaderboard") {
      setScreen("LEADERBOARD");
    } else if (path === "/profile") {
      setScreen("PROFILE");
    } else if (path === "/singleplayer") {
      setScreen("SINGLEPLAYER");
    } else if (path === "/arena") {
      // Pinpoint Route Protection: Direct address bar access to /arena is blocked if there's no active game session
      if (screen !== "ARENA" && !gameState.active) {
        setScreen("MENU");
      } else {
        setScreen("ARENA");
      }
    }
  }, [location.pathname, authLoading, user, isGuestSession]);

  // Block page scrolling when match winner overlay is active to keep the background static and focused
  const matchWinnerRef = useRef(null);
  useEffect(() => {
    matchWinnerRef.current = matchWinner;

    if (matchWinner) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }

    return () => {
      document.body.style.overflow = "";
    };
  }, [matchWinner]);

  // Light HTML5 Canvas Confetti Rain Effect on match victory (lasts for 3 seconds)
  const canvasRef = useRef(null);
  useEffect(() => {
    if (!matchWinner || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    let animationFrameId;
    let active = true;

    const timeoutId = setTimeout(() => {
      active = false;
    }, 3000);

    // Resize canvas
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = [
      "#10b981",
      "#16a34a",
      "#eab308",
      "#ffb800",
      "#ffffff",
      "#4ade80",
    ];
    const confettis = Array.from({ length: 150 }).map(() => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height - canvas.height,
      r: Math.random() * 6 + 4,
      d: Math.random() * canvas.height,
      color: colors[Math.floor(Math.random() * colors.length)],
      tilt: Math.random() * 10 - 5,
      tiltAngleIncremental: Math.random() * 0.07 + 0.02,
      tiltAngle: 0,
    }));

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let particlesOnScreen = 0;

      confettis.forEach((p, index) => {
        p.tiltAngle += p.tiltAngleIncremental;
        p.y += (Math.cos(p.d) + 3 + p.r / 2) / 2;
        p.x += Math.sin(p.tiltAngle);
        p.tilt = Math.sin(p.tiltAngle - index / 3) * 15;

        // Loop back to top (only if active)
        if (p.y > canvas.height) {
          if (active) {
            p.x = Math.random() * canvas.width;
            p.y = -20;
            p.tilt = Math.random() * 10 - 5;
            particlesOnScreen++;
          }
        } else {
          particlesOnScreen++;
        }

        if (p.y <= canvas.height) {
          ctx.beginPath();
          ctx.lineWidth = p.r;
          ctx.strokeStyle = p.color;
          ctx.moveTo(p.x + p.tilt + p.r / 2, p.y);
          ctx.lineTo(p.x + p.tilt, p.y + p.tilt + p.r / 2);
          ctx.stroke();
        }
      });

      if (particlesOnScreen > 0) {
        animationFrameId = requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    draw();

    // Handle resize
    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(animationFrameId);
      clearTimeout(timeoutId);
      if (canvas && ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      window.removeEventListener("resize", handleResize);
    };
  }, [matchWinner]);

  if (authLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-brand-dark text-brand-light">
        <div className="glass-panel p-8 rounded-3xl flex flex-col items-center gap-4 border border-brand-primary/20 shadow-[0_0_50px_rgba(16,185,129,0.15)] animate-pulse max-w-sm w-full text-center">
          <div className="bg-brand-primary/20 text-brand-primary p-4 rounded-2xl animate-spin-slow">
            <Shield className="w-10 h-10 fill-brand-primary/10 text-brand-primary" />
          </div>
          <div>
            <h2 className="text-xl font-black uppercase tracking-widest text-emerald-500">
              CrossTeam Clash
            </h2>
            <p className="text-slate-400 text-xs font-bold uppercase tracking-wider mt-2">
              Verifying connection...
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen relative overflow-hidden">
      {/* Background patterns */}
      <div className="absolute top-0 left-0 right-0 h-[500px] bg-gradient-to-b from-brand-primary/10 to-transparent pointer-events-none" />

      {/* Spectacular Match Champion Victory Overlay */}
      {matchWinner && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-brand-dark/90 backdrop-blur-md animate-fade-in flex items-center justify-center p-4">
          <div className="glass-panel p-5 sm:p-10 rounded-3xl border border-brand-primary/30 max-w-md w-full text-center flex flex-col items-center gap-4 sm:gap-6 shadow-[0_0_50px_rgba(99,102,241,0.25)] animate-scale-in my-auto">
            {matchWinner === "Draw" ? (
              <>
                <div className="p-2.5 sm:p-4 bg-amber-500/20 text-amber-400 rounded-full animate-pulse border border-amber-500/30">
                  <span className="text-3xl sm:text-5xl">🤝</span>
                </div>
                <div>
                  <h2 className="text-2xl sm:text-3xl font-black tracking-wide text-amber-400 uppercase">
                    MATCH DRAWN!
                  </h2>
                  <p className="text-base sm:text-lg font-bold text-brand-light mt-1.5 sm:mt-2">
                    Friendship Wins!
                  </p>
                  <p className="text-brand-textMuted text-xs mt-0.5 sm:mt-1">
                    {isCustomRoom && customSettings?.gameMode === "survival"
                      ? "No winner emerged in the survival struggle."
                      : "No winner emerged due to consecutive AFK rounds."}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="p-2.5 sm:p-4 bg-brand-primary/20 text-brand-primary rounded-full animate-bounce">
                  <Trophy className="w-10 h-10 sm:w-16 sm:h-16 fill-brand-primary/10 text-brand-primary" />
                </div>
                <div>
                  <h2 className="text-2xl sm:text-3xl font-black tracking-wide text-brand-primary uppercase">
                    MATCH CHAMPION!
                  </h2>
                  <p className="text-base sm:text-lg font-bold text-brand-light mt-1.5 sm:mt-2">
                    {matchWinner} has won the match!
                  </p>
                  <p className="text-brand-textMuted text-xs mt-0.5 sm:mt-1">
                    {isCustomRoom && customSettings?.gameMode === "survival"
                      ? "Successfully won the survival struggle!"
                      : `First to reach ${isCustomRoom ? (customSettings?.targetScore || 3) : 3} victories`}
                  </p>
                </div>
              </>
            )}

            {/* Premium MMR & League updates progression visual */}
            {(() => {
              const matchStats = roundResult?.matchStats;
              if (isGuestSession) {
                return (
                  <div className="w-full bg-amber-500/10 border border-amber-500/30 text-amber-300 p-3 sm:p-3.5 rounded-2xl text-xs font-bold leading-relaxed shadow-sm">
                    📢 Guest Session: MMR and stats updates are locked. Please register to save progress!
                  </div>
                );
              } else if (matchStats) {
                const isWinner = matchWinner === selfName;
                const updates = isWinner
                  ? matchStats.winnerUpdates
                  : matchStats.loserUpdates;
                if (updates) {
                  return (
                    <div
                      className={`w-full border p-3 sm:p-4 rounded-2xl flex flex-col items-center gap-1 sm:gap-1.5 shadow-sm ${
                        isWinner
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.1)] animate-pulse"
                          : "bg-rose-500/10 border-rose-500/30 text-rose-300 shadow-[0_0_15px_rgba(244,63,94,0.1)]"
                      }`}
                    >
                      <span className="text-[10px] uppercase font-black tracking-widest text-brand-textMuted">
                        Ranked Rating Update
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black">
                          {updates.mmrChange}
                        </span>
                        <span className="text-xs bg-white/10 px-2.5 py-0.5 rounded-full font-extrabold uppercase">
                          {updates.newLeague}
                        </span>
                      </div>
                      <span className="text-[10px] text-brand-textMuted font-bold">
                        New Rating: {updates.newMMR} MMR
                      </span>
                    </div>
                  );
                }
              }
              return null;
            })()}

            <div className="w-full bg-brand-dark/65 border border-brand-border/60 p-3.5 rounded-2xl mt-1.5 sm:mt-2 text-xs flex flex-col gap-1.5 sm:gap-2 shadow-inner">
              <p className="text-brand-secondary uppercase font-black tracking-wider text-[10px]">
                Match Results
              </p>
              <div className="h-px bg-brand-border/30 my-0.5" />
              {players.map((p) => {
                const isWinner = p.name === matchWinner;
                return (
                  <div
                    key={p.id}
                    className="flex justify-between items-center text-sm font-semibold"
                  >
                    <span
                      className={
                        isWinner
                          ? "text-emerald-400 font-extrabold flex items-center gap-1 animate-pulse"
                          : "text-brand-light"
                      }
                    >
                      {isWinner ? `🏆 ${p.name}` : p.name}
                    </span>
                    <span
                      className={
                        isWinner
                          ? "font-mono font-black text-brand-secondary"
                          : "font-mono text-brand-textMuted"
                      }
                    >
                      {isCustomRoom && customSettings?.gameMode === "survival"
                        ? `${p.score} HP`
                        : `${p.score} pts`}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Rematch Actions Panel */}
            <div className="w-full flex flex-col gap-3 mt-1.5 sm:mt-2">
              {isRematchRejected ? (
                <p className="text-xs text-rose-500 font-extrabold animate-pulse">
                  ⚠️ Opponent returned to main menu. Rematch unavailable.
                </p>
              ) : (
                <>
                  {rematchVotes.includes(selfSocketId) && (
                    <p className="text-xs text-emerald-600 font-extrabold animate-pulse">
                      ⏳ Waiting for opponent's response...
                    </p>
                  )}
                  {rematchVotes.length > 0 &&
                    !rematchVotes.includes(selfSocketId) && (
                      <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2.5 rounded-xl text-xs font-black animate-bounce flex items-center justify-center gap-1.5 shadow-sm">
                        <span>🎮</span>
                        <span>Opponent has offered a rematch!</span>
                      </div>
                    )}
                </>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 w-full">
                <button
                  onClick={requestRematch}
                  disabled={
                    isRematchRejected || rematchVotes.includes(selfSocketId)
                  }
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-wider py-3 sm:py-3.5 rounded-xl transition-all shadow-sm active:translate-y-[1px] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {rematchVotes.includes(selfSocketId)
                    ? "Rematch Voted"
                    : "Rematch"}
                </button>
                <button
                  onClick={leaveArena}
                  className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider py-3 sm:py-3.5 rounded-xl transition-all shadow-sm active:translate-y-[1px] cursor-pointer"
                >
                  Return to Main Menu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Premium Toast Notification */}
      {toast && (
        <div className="fixed top-24 left-0 right-0 z-50 flex justify-center pointer-events-none px-4">
          <div className="glass-panel p-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 text-rose-300 shadow-[0_4px_30px_rgba(244,63,94,0.15)] flex items-center gap-3 backdrop-blur-md max-w-md w-full pointer-events-auto animate-scale-in">
            <span className="text-lg">⚠️</span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold leading-relaxed">
                {toast.message}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Main Premium Navbar */}
      <header className="border-b border-brand-border/40 bg-brand-dark/60 backdrop-blur-md sticky top-0 z-50 px-3 py-3 sm:px-6 sm:py-4 flex items-center justify-between shadow-sm">
        <div
          onClick={handleLogoClick}
          className={`flex items-center gap-2 sm:gap-3 select-none ${
            screen !== "AUTH"
              ? "cursor-pointer hover:opacity-90 active:scale-95 transition-all duration-150"
              : ""
          }`}
        >
          <div className="bg-brand-primary p-1.5 sm:p-2 rounded-lg sm:rounded-xl text-white shadow-[0_4px_12px_rgba(22,163,74,0.25)]">
            <Shield className="w-4.5 h-4.5 sm:w-5 sm:h-5 fill-white" />
          </div>
          <div>
            <h1 className="font-extrabold text-sm sm:text-xl tracking-wider uppercase text-brand-light flex items-center gap-1">
              CrossTeam <span className="text-brand-secondary">Clash</span>
            </h1>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-widest mt-0.5 sm:block hidden">
              Football Grid Arena
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-4">
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`w-2.5 h-2.5 rounded-full ${isConnected ? "bg-brand-accent animate-pulse" : "bg-rose-500"}`}
            />
            <span className="text-brand-textMuted font-medium sm:block hidden">
              {isConnected ? "Arena Connected" : "Connecting..."}
            </span>
          </div>

          {screen !== "AUTH" && (
            <button
              onClick={() =>
                setScreen(screen === "LEADERBOARD" ? "MENU" : "LEADERBOARD")
              }
              className={`p-2 rounded-xl border transition-all cursor-pointer flex items-center justify-center gap-1 shadow-sm ${
                screen === "LEADERBOARD"
                  ? "bg-brand-accent/20 border-brand-accent text-brand-accent shadow-[0_0_15px_rgba(234,179,8,0.15)] animate-pulse"
                  : "bg-brand-dark/40 border-brand-border/40 text-brand-textMuted hover:text-brand-accent hover:border-brand-accent/35"
              }`}
              title="Leaderboard"
            >
              <Trophy className="w-4 h-4 fill-current" />
            </button>
          )}

          {screen !== "AUTH" && selfName && (
            <>
              <div className="h-5 w-px bg-brand-border/40 sm:block hidden" />
              <div className="group relative flex items-center gap-1.5 sm:gap-2.5 cursor-pointer py-1 px-1.5 sm:py-1.5 sm:px-3.5 rounded-xl hover:bg-brand-dark/40 transition-all duration-300 select-none">
                <div
                  className={`w-8 h-8 rounded-lg bg-gradient-to-br ${getAvatarColor(selfName)} flex items-center justify-center font-black text-white text-xs shadow-sm`}
                >
                  {getInitials(selfName)}
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex flex-col sm:flex hidden text-left">
                    <span className="text-xs font-black text-brand-light leading-tight">
                      {selfName}
                    </span>
                    <span className="text-[9px] text-brand-textMuted leading-none font-bold uppercase tracking-widest">
                      {isGuestSession ? "Guest" : user?.league || "Bronze V"}
                    </span>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-brand-textMuted group-hover:text-brand-light transition-all duration-300 group-hover:rotate-180" />
                </div>

                {/* Hover Dropdown Menu */}
                <div className="absolute right-0 top-full mt-2 w-48 bg-brand-dark/95 border border-brand-border/60 backdrop-blur-md rounded-2xl shadow-2xl p-2 flex flex-col gap-1 transition-all duration-300 opacity-0 scale-95 pointer-events-none group-hover:opacity-100 group-hover:scale-100 group-hover:pointer-events-auto origin-top-right z-50 text-left before:absolute before:-top-2 before:left-0 before:right-0 before:h-2 before:content-['']">
                  <button
                    onClick={() => setScreen("PROFILE")}
                    className="w-full text-left px-3 py-2.5 text-xs font-bold text-slate-350 hover:text-white hover:bg-brand-primary/10 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <User className="w-3.5 h-3.5 text-brand-primary" />
                    <span>Profile Details</span>
                  </button>
                  <button
                    onClick={() => alert("Game settings and preferences coming soon!")}
                    className="w-full text-left px-3 py-2.5 text-xs font-bold text-slate-350 hover:text-white hover:bg-brand-primary/10 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-brand-accent" />
                    <span>Game Settings</span>
                  </button>
                  <div className="h-px bg-brand-border/20 my-1" />
                  <button
                    onClick={logoutUser}
                    className="w-full text-left px-3 py-2.5 text-xs font-bold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isGuestSession ? "Exit Session" : "Log Out"}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Screen Render */}
      {/* Screen Render */}
      <Routes>
        <Route path="/auth" element={<AuthScreen onAuthSuccess={loginUser} onGuestLogin={loginAsGuest} />} />
        <Route path="/menu" element={
          <MainMenu
            selfName={selfName}
            onSetName={setName}
            isSearching={isSearching}
            onStartMatchmaking={startMatchmaking}
            onCancelMatchmaking={cancelMatchmaking}
            isSearchingRanked={isSearchingRanked}
            onStartRankedMatchmaking={startRankedMatchmaking}
            onCancelRankedMatchmaking={cancelRankedMatchmaking}
            onlineCount={onlineCount}
            user={user}
            isGuestSession={isGuestSession}
            logoutUser={logoutUser}
            setScreen={setScreen}
            isCustomRoom={isCustomRoom}
            customRoomCode={customRoomCode}
            customSettings={customSettings}
            onCreateCustomRoom={createCustomRoom}
            onJoinCustomRoom={joinCustomRoom}
            setCustomRoomCode={setCustomRoomCode}
          />
        } />
        <Route path="/leaderboard" element={<LeaderboardScreen onBack={() => setScreen("MENU")} />} />
        <Route path="/singleplayer" element={
          <SinglePlayer
            user={user}
            isGuestSession={isGuestSession}
            setUser={setUser}
            onBack={() => setScreen("MENU")}
          />
        } />
        <Route path="/profile" element={
          showAnalytics ? (
            <AnalyticsDashboard onBack={() => setShowAnalytics(false)} />
          ) : (
            <ProfileDetail
              selfName={selfName}
              user={user}
              isGuestSession={isGuestSession}
              nameInput={nameInput}
              setNameInput={setNameInput}
              isEditingName={isEditingName}
              setIsEditingName={setIsEditingName}
              handleSaveName={handleSaveName}
              onBack={() => setScreen("MENU")}
              onSignUpLogin={logoutUser}
              onShowAnalytics={() => setShowAnalytics(true)}
            />
          )
        } />
        <Route path="/arena" element={
          <GameArena
            gameState={gameState}
            timerSeconds={timerSeconds}
            allPlayers={allPlayers}
            onSubmitGuess={submitGuess}
            onSkipRound={skipRound}
            roundResult={roundResult}
            selfSocketId={selfSocketId}
            skipVotes={skipVotes}
            allTeams={allTeams}
            pendingTeams={pendingTeams}
            selfName={selfName}
            onSubmitTeam={submitTeam}
            onSetName={setName}
            isSelfLocked={isSelfLocked}
            players={players}
            logs={logs}
            onLeaveArena={leaveArena}
            isCustomRoom={isCustomRoom}
            customSettings={customSettings}
            lobbyTimerSeconds={lobbyTimerSeconds}
          />
        } />
        {/* Default Fallback Redirect */}
        <Route path="*" element={<Navigate to="/menu" replace />} />
      </Routes>

      {/* Premium Footer */}
      <footer className="border-t border-brand-border/30 bg-brand-dark/20 text-center py-5 text-xs text-brand-textMuted mt-auto relative z-0">
        <p>
          © 2026 CrossTeam Clash. Rebuilt to Premium Beta with React + SQLite.
        </p>
      </footer>



      {/* HTML5 Canvas Victory Confetti */}
      <canvas
        ref={canvasRef}
        className="fixed inset-0 pointer-events-none z-50"
      />
    </div>
  );
}
