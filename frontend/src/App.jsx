import React, { useState, useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { Shield, Trophy } from "lucide-react";
import MainMenu from "./screens/MainMenu";
import GameArena from "./screens/GameArena";
import "./App.css";

// Socket client instance
let socket;

export default function App() {
  const [isConnected, setIsConnected] = useState(false);
  const [selfName, setSelfName] = useState("");
  const [selfSocketId, setSelfSocketId] = useState("");

  // Navigation & Matchmaking Screen State
  const [screen, setScreen] = useState("MENU"); // 'MENU' or 'ARENA'
  const [isSearching, setIsSearching] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);

  // Game database autocomplete elements
  const [allPlayers, setAllPlayers] = useState([]);
  const [allTeams, setAllTeams] = useState([]);

  // Game states
  const [players, setPlayers] = useState([]); // Array of { id, name, score }
  const [pendingTeams, setPendingTeams] = useState([]); // Names of locked-in players
  const [gameState, setGameState] = useState({
    active: false,
    team1: null,
    team2: null,
    matchCount: 0,
  });
  const [timerSeconds, setTimerSeconds] = useState(30);
  const [roundResult, setRoundResult] = useState(null); // Result details from roundOver
  const [logs, setLogs] = useState([]); // Array of { timestamp, message, isSystem }

  // Skip votes state
  const [skipVotes, setSkipVotes] = useState({ votes: 0, required: 1 });
  // Match champion state
  const [matchWinner, setMatchWinner] = useState(null);
  // Floating alert state
  const [toast, setToast] = useState(null);

  // Rematch States
  const [rematchVotes, setRematchVotes] = useState([]);
  const [isRematchRejected, setIsRematchRejected] = useState(false);

  // Sync ref and block page scrolling when match winner overlay is active to keep the background static and focused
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



  // Light HTML5 Canvas Confetti Rain Effect on match victory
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
    
    const colors = ["#10b981", "#16a34a", "#eab308", "#ffb800", "#ffffff", "#4ade80"];
    const confettis = Array.from({ length: 150 }).map(() => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height - canvas.height,
      r: Math.random() * 6 + 4,
      d: Math.random() * canvas.height,
      color: colors[Math.floor(Math.random() * colors.length)],
      tilt: Math.random() * 10 - 5,
      tiltAngleIncremental: Math.random() * 0.07 + 0.02,
      tiltAngle: 0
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

  // Connect sockets on mount
  useEffect(() => {
    // In production/dev, connects to host domain
    socket = io();

    socket.on("connect", () => {
      setIsConnected(true);
      addLog("Successfully connected to the arena!", true);
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
      addLog("Disconnected from server. Reconnecting...", true);
    });

    socket.on("playerIdentity", ({ name, socketId }) => {
      setSelfName(name);
      setSelfSocketId(socketId);
    });

    socket.on("playersUpdated", (updatedPlayers) => {
      setPlayers(updatedPlayers);
      setOnlineCount(updatedPlayers.length);
    });

    socket.on("allPlayers", (list) => {
      setAllPlayers(list);
    });

    socket.on("allTeams", (list) => {
      setAllTeams(list);
    });

    socket.on("pendingTeamsUpdated", (lockedNames) => {
      setPendingTeams(lockedNames);
    });

    socket.on("gameState", (state) => {
      setGameState({
        active: state.active,
        team1: state.team1,
        team2: state.team2,
        matchCount: state.matchCount || 0,
      });
      if (state.timerSeconds) setTimerSeconds(state.timerSeconds);
    });

    socket.on("roundStarted", ({ team1, team2, matchCount }) => {
      setRoundResult(null);
      setSkipVotes({ votes: 0, required: 1 });
      setGameState({
        active: true,
        team1,
        team2,
        matchCount: matchCount || 0,
      });
      addLog(
        `🔥 Race started! ${team1} vs ${team2}. Who played for both?`,
        true,
      );
    });

    socket.on("timerUpdate", (seconds) => {
      setTimerSeconds(seconds);
    });

    socket.on("skipVoteUpdate", ({ votes, required }) => {
      setSkipVotes({ votes, required });
    });

    socket.on("roundOver", (result) => {
      setRoundResult(result);
      setSkipVotes({ votes: 0, required: 1 });

      if (result.reason === "win") {
        addLog(
          `🏆 ${result.winner} WON! The answer was ${result.answer}.`,
          true,
        );
      }

      if (result.isMatchWon) {
        setMatchWinner(result.winner);
      }

      // Automatically clear result and reset game board after 5 seconds to match backend cooldown ONLY IF match is not won
      if (!result.isMatchWon) {
        setTimeout(() => {
          setRoundResult(null);
          setGameState({ active: false, team1: null, team2: null });
        }, 5000);
      }
    });

    socket.on("chatMessage", ({ message, isSystem }) => {
      addLog(message, isSystem);
    });

    socket.on("incorrectGuess", (guess) => {
      addLog(`❌ Incorrect guess submitted: "${guess}"`, true);
    });

    socket.on("noMatchingPlayers", ({ team1, team2 }) => {
      setToast({
        message: `⚠️ Ortak Oyuncu Bulunamadı! Veritabanımızda hem ${team1} hem de ${team2} forması giymiş bir oyuncu bulunmuyor. Lütfen başka takımlar seçin!`,
        type: "error",
      });
      // Auto-dismiss after 5 seconds
      setTimeout(() => {
        setToast(null);
      }, 5000);
    });

    socket.on("sameTeamSelected", ({ team }) => {
      setToast({
        message: `⚠️ İkiniz de aynı takımı (${team}) seçtiniz! Adil bir rekabet için lütfen farklı takımlar belirleyin.`,
        type: "error",
      });
      setTimeout(() => {
        setToast(null);
      }, 5000);
    });

    // Room Matchmaking Sockets
    socket.on("matchFound", ({ roomId }) => {
      setScreen("ARENA");
      setIsSearching(false);
      setIsRematchRejected(false);
      setRematchVotes([]);
      addLog(`🎯 Match found! Entered Quick Match room: ${roomId}`, true);
    });

    socket.on("opponentLeft", () => {
      setIsRematchRejected(true);
      // Only auto-redirect if NOT currently looking at the final victory screen, so they can leave at their own pace
      if (!matchWinnerRef.current) {
        setToast({
          message:
            "⚠️ Rakip odadan ayrıldı. Ana menüye yönlendiriliyorsunuz...",
          type: "error",
        });
        setTimeout(() => {
          setToast(null);
          setScreen("MENU");
          setIsRematchRejected(false);
          setMatchWinner(null);
          setRoundResult(null);
          setGameState({ active: false, team1: null, team2: null });
        }, 3000);
      }
    });

    // Rematch Socket Handlers
    socket.on("rematchVoteUpdate", ({ votes }) => {
      setRematchVotes(votes);
    });

    socket.on("rematchStarted", () => {
      setMatchWinner(null);
      setRoundResult(null);
      setGameState({ active: false, team1: null, team2: null });
      setRematchVotes([]);
      setIsRematchRejected(false);
      addLog("🔄 Rematch started! Select your new teams.", true);
    });

    socket.on("rematchRejected", () => {
      setIsRematchRejected(true);
      addLog("🚫 Opponent declined the rematch and returned to menu.", true);
    });

    return () => {
      socket.disconnect();
    };
  }, []); // mount-only, zero reconnects!

  const addLog = (message, isSystem = false) => {
    setLogs((prev) => [...prev, { timestamp: new Date(), message, isSystem }]);
  };

  const handleStartMatchmaking = () => {
    setIsSearching(true);
    socket.emit("joinQuickMatch");
    addLog("🔍 Matchmaking started: Searching for an arena opponent...", true);
  };

  const handleCancelMatchmaking = () => {
    setIsSearching(false);
    socket.emit("leaveQueue");
    addLog("🚫 Matchmaking cancelled.", true);
  };

  const handleLeaveArena = () => {
    socket.emit("leaveRoom");
    setScreen("MENU");
    setMatchWinner(null);
    setRoundResult(null);
    setGameState({ active: false, team1: null, team2: null });
    setIsRematchRejected(false);
    setRematchVotes([]);
    addLog("🚪 Left the game arena. Returning to Main Menu.", true);
  };

  const handleRequestRematch = () => {
    socket.emit("requestRematch");
  };

  const handleSubmitTeam = (team) => {
    socket.emit("submitTeam", team);
  };

  const handleSetName = (newName) => {
    socket.emit("setPlayerName", newName);
  };

  const handleSubmitGuess = (guess) => {
    socket.emit("submitGuess", guess);
  };

  const handleSkipRound = () => {
    socket.emit("skipRound");
  };

  // Compute if current client is locked in
  const isSelfLocked = pendingTeams.includes(selfName);

  return (
    <div className="flex flex-col min-h-screen relative overflow-hidden">
      {/* Background patterns */}
      <div className="absolute top-0 left-0 right-0 h-[500px] bg-gradient-to-b from-brand-primary/10 to-transparent pointer-events-none" />

      {/* Spectacular Match Champion Victory Overlay */}
      {matchWinner && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-brand-dark/90 backdrop-blur-md animate-fade-in">
          <div className="glass-panel p-10 rounded-3xl border border-brand-primary/30 max-w-md w-full text-center flex flex-col items-center gap-6 shadow-[0_0_50px_rgba(99,102,241,0.25)] animate-scale-in">
            <div className="p-4 bg-brand-primary/20 text-brand-primary rounded-full animate-bounce">
              <Trophy className="w-16 h-16 fill-brand-primary/10 text-brand-primary" />
            </div>
            <div>
              <h2 className="text-3xl font-black tracking-wide text-brand-primary uppercase">
                MATCH CHAMPION!
              </h2>
              <p className="text-lg font-bold text-brand-light mt-2">
                {matchWinner} has won the match!
              </p>
              <p className="text-brand-textMuted text-xs mt-1">
                First to reach 3 victories
              </p>
            </div>
            <div className="w-full bg-slate-100/80 border border-slate-200 p-4 rounded-2xl mt-2 text-xs flex flex-col gap-2 shadow-inner">
              <p className="text-slate-500 uppercase font-black tracking-wider text-[10px]">
                Match Results
              </p>
              <div className="h-px bg-slate-200 my-0.5" />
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
                          ? "text-emerald-600 font-extrabold flex items-center gap-1 animate-pulse"
                          : "text-slate-600"
                      }
                    >
                      {isWinner ? `🏆 ${p.name}` : p.name}
                    </span>
                    <span
                      className={
                        isWinner
                          ? "font-mono font-black text-emerald-600"
                          : "font-mono text-slate-500"
                      }
                    >
                      {isWinner ? "3 pts" : `${p.score} pts`}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Rematch Actions Panel */}
            <div className="w-full flex flex-col gap-3 mt-2">
              {isRematchRejected ? (
                <p className="text-xs text-rose-500 font-extrabold animate-pulse">
                  ⚠️ Rakip ana menüye döndü. Tekrar oynanamaz.
                </p>
              ) : (
                <>
                  {rematchVotes.includes(selfSocketId) && (
                    <p className="text-xs text-emerald-600 font-extrabold animate-pulse">
                      ⏳ Rakibin kabul etmesi bekleniyor...
                    </p>
                  )}
                  {rematchVotes.length > 0 && !rematchVotes.includes(selfSocketId) && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2.5 rounded-xl text-xs font-black animate-bounce flex items-center justify-center gap-1.5 shadow-sm">
                      <span>🎮</span>
                      <span>Rakibin rövanş (Rematch) teklif etti!</span>
                    </div>
                  )}
                </>
              )}

              <div className="flex gap-3">
                <button
                  onClick={handleRequestRematch}
                  disabled={
                    isRematchRejected || rematchVotes.includes(selfSocketId)
                  }
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-wider py-3.5 rounded-xl transition-all shadow-sm active:translate-y-[1px] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {rematchVotes.includes(selfSocketId)
                    ? "Rematch Voted"
                    : "Rematch"}
                </button>
                <button
                  onClick={handleLeaveArena}
                  className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider py-3.5 rounded-xl transition-all shadow-sm active:translate-y-[1px] cursor-pointer"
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
      <header className="border-b border-brand-border/40 bg-brand-dark/60 backdrop-blur-md sticky top-0 z-50 px-6 py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="bg-brand-primary p-2 rounded-xl text-white shadow-[0_4px_12px_rgba(22,163,74,0.25)]">
            <Shield className="w-5 h-5 fill-white" />
          </div>
          <div>
            <h1 className="font-extrabold text-xl tracking-wider uppercase text-brand-light flex items-center gap-1.5">
              CrossTeam <span className="text-brand-secondary">Clash</span>
            </h1>
            <p className="text-[10px] text-brand-textMuted uppercase font-bold tracking-widest mt-0.5 sm:block hidden">
              Football Grid Arena
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`w-2.5 h-2.5 rounded-full ${isConnected ? "bg-brand-accent animate-pulse" : "bg-rose-500"}`}
            />
            <span className="text-brand-textMuted font-medium sm:block hidden">
              {isConnected ? "Arena Connected" : "Connecting..."}
            </span>
          </div>
        </div>
      </header>

      {/* Screen Render */}
      {screen === "MENU" ? (
        <MainMenu
          selfName={selfName}
          onSetName={handleSetName}
          isSearching={isSearching}
          onStartMatchmaking={handleStartMatchmaking}
          onCancelMatchmaking={handleCancelMatchmaking}
          onlineCount={onlineCount}
        />
      ) : (
        <GameArena
          gameState={gameState}
          timerSeconds={timerSeconds}
          allPlayers={allPlayers}
          onSubmitGuess={handleSubmitGuess}
          onSkipRound={handleSkipRound}
          roundResult={roundResult}
          selfSocketId={selfSocketId}
          skipVotes={skipVotes}
          allTeams={allTeams}
          pendingTeams={pendingTeams}
          selfName={selfName}
          onSubmitTeam={handleSubmitTeam}
          onSetName={handleSetName}
          isSelfLocked={isSelfLocked}
          players={players}
          logs={logs}
          onLeaveArena={handleLeaveArena}
        />
      )}

      {/* Premium Footer */}
      <footer className="border-t border-brand-border/30 bg-brand-dark/20 text-center py-5 text-xs text-brand-textMuted mt-auto relative z-0">
        <p>© 2026 CrossTeam Clash. Rebuilt to Premium Beta with React + SQL.</p>
      </footer>

      {/* HTML5 Canvas Victory Confetti */}
      <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-50" />
    </div>
  );
}
