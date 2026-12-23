import { useState, useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { getSessionId } from "../utils/analytics";
import { getActiveSport, withSport } from "../config/sport";

// Socket client instance singleton
let socket;

export default function useArenaSocket() {
  const [isConnected, setIsConnected] = useState(false);
  const [selfName, setSelfName] = useState("");
  const [selfSocketId, setSelfSocketId] = useState("");

  // Navigation & Matchmaking Screen State
  const [screen, setScreen] = useState("AUTH"); // 'AUTH', 'MENU' or 'ARENA'
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchingRanked, setIsSearchingRanked] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);

  // Custom Lobby states
  const [isCustomRoom, setIsCustomRoom] = useState(false);
  const [customRoomCode, setCustomRoomCode] = useState("");
  const [customSettings, setCustomSettings] = useState({
    gameMode: "classic",
    regionFilter: "all",
    difficulty: "all",
    startingHP: 5000,
    targetScore: 3,
    timeLimit: 30
  });

  // Authentication & Guest Session states
  const [user, setUser] = useState(null); // stores { id, username, mmr, league, wins, losses, avatar_url }
  const [isGuestSession, setIsGuestSession] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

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
  const [lobbyTimerSeconds, setLobbyTimerSeconds] = useState(30);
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

  const matchWinnerRef = useRef(null);
  const selfNameRef = useRef(selfName);
  const screenRef = useRef(screen);
  const guestRejectedRef = useRef(false);

  // Keep matchWinnerRef and selfNameRef synced to check inside listeners
  useEffect(() => {
    matchWinnerRef.current = matchWinner;
  }, [matchWinner]);

  useEffect(() => {
    selfNameRef.current = selfName;
  }, [selfName]);

  useEffect(() => {
    screenRef.current = screen;
    // Guest left an offline mode after a rejected reconnect: retry, so connect_error returns them to AUTH
    if (screen === "MENU" && guestRejectedRef.current) {
      guestRejectedRef.current = false;
      socket.connect();
    }
  }, [screen]);

  // Check auth status on mount
  useEffect(() => {
    async function checkAuth() {
      try {
        const response = await fetch(withSport("/api/auth/me"));
        if (response.ok) {
          const userData = await response.json();
          setUser(userData);
          setScreen("MENU");
        } else {
          // If no auth token, check if there is an active guest session in sessionStorage
          const savedGuest = sessionStorage.getItem("crossteam_clash_guest_name");
          if (savedGuest) {
            setIsGuestSession(true);
            setSelfName(savedGuest);
            setScreen("MENU");
          } else {
            setScreen("AUTH");
          }
        }
      } catch (err) {
        console.error("[Auth] Error checking auth status:", err);
        setScreen("AUTH");
      } finally {
        setAuthLoading(false);
      }
    }
    checkAuth();
  }, []);

  const addLog = (message, isSystem = false) => {
    setLogs((prev) => [...prev, { timestamp: new Date(), message, isSystem }]);
  };

  const isAuthActive = screen !== "AUTH";

  // Connect sockets on mount or auth change
  useEffect(() => {
    // Lazy Socket Connection: Only open connection if we have authenticated OR chosen guest play
    if (!isAuthActive) return;

    socket = io({
      transports: ["websocket"],
      auth: {
        sessionId: getSessionId(),
        sport: getActiveSport(),
        nickname: isGuestSession ? selfNameRef.current : null,
        turnstileToken: isGuestSession ? sessionStorage.getItem("crossteam_clash_turnstile_token") : null
      }
    });

    socket.on("connect", () => {
      setIsConnected(true);
      addLog("Successfully connected to the arena!", true);
      // Sync guest nickname immediately if connecting as a guest
      if (isGuestSession && selfNameRef.current) {
        socket.emit("setPlayerName", selfNameRef.current);
      }
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
      addLog("Disconnected from server. Reconnecting...", true);
    });

    socket.on("connect_error", (err) => {
      const msg = err && typeof err.message === "string" ? err.message : "";
      if (isGuestSession && msg.startsWith("Security verification failed")) {
        // These modes work without the socket, so do not interrupt a running game
        if (["SINGLEPLAYER", "DAILY_CHALLENGE", "CAREER_PUZZLE"].includes(screenRef.current)) {
          guestRejectedRef.current = true;
          return;
        }
        sessionStorage.removeItem("crossteam_clash_turnstile_token");
        sessionStorage.removeItem("crossteam_clash_guest_name");
        setIsConnected(false);
        setIsGuestSession(false);
        setIsSearching(false);
        setIsSearchingRanked(false);
        setIsCustomRoom(false);
        setCustomRoomCode("");
        setMatchWinner(null);
        setRoundResult(null);
        setGameState({ active: false, team1: null, team2: null });
        setScreen("AUTH");
        setToast({
          message: "Please verify again to continue as a guest.",
          type: "error",
        });
        setTimeout(() => {
          setToast(null);
        }, 5000);
        socket.disconnect();
      }
    });

    socket.on("playerIdentity", ({ name, socketId, isGuest, mmr, league }) => {
      setSelfName(name);
      setSelfSocketId(socketId);
      // Keep user state in sync with updated database values from socket handshake
      if (!isGuest && user) {
        setUser((prev) => prev ? { ...prev, username: name, mmr, league } : null);
      }
    });

    socket.on("playersUpdated", (updatedPlayers) => {
      setPlayers(updatedPlayers);
    });

    socket.on("globalPlayersUpdated", (globalPlayers) => {
      setOnlineCount(globalPlayers.length);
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

    socket.on("lobbyTimerUpdate", (seconds) => {
      setLobbyTimerSeconds(seconds);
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
        
        // Relational profile stats update in frontend user state
        if (result.matchStats) {
          const stats = result.matchStats;
          const isWinner = result.winner === selfNameRef.current;
          
          if (!isGuestSession) {
            setUser(prev => {
              if (!prev) return null;
              const updates = isWinner ? stats.winnerUpdates : stats.loserUpdates;
              if (updates) {
                return {
                  ...prev,
                  mmr: updates.newMMR,
                  league: updates.newLeague,
                  wins: isWinner ? (prev.wins || 0) + 1 : prev.wins,
                  losses: !isWinner ? (prev.losses || 0) + 1 : prev.losses
                };
              }
              return prev;
            });
          }
        }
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

    socket.on("playerAlreadyUsed", (payload) => {
      const msg =
        (payload && payload.message) ||
        "This player has already been used in this match!";
      setToast({
        message: `⚠️ ${msg}`,
        type: "error",
      });
      addLog(`⚠️ ${msg}`, true);
      setTimeout(() => {
        setToast(null);
      }, 5000);
    });

    socket.on("noMatchingPlayers", ({ team1, team2, reason }) => {
      const message =
        reason === "all_used"
          ? `⚠️ All players who played for both ${team1} and ${team2} have already been used in this match. Please select different teams!`
          : `⚠️ No Common Player Found! No player in our database has played for both ${team1} and ${team2}. Please select different teams!`;
      setToast({
        message,
        type: "error",
      });
      // Auto-dismiss after 5 seconds
      setTimeout(() => {
        setToast(null);
      }, 5000);
    });

    socket.on("sameTeamSelected", ({ team }) => {
      setToast({
        message: `⚠️ Both players selected the same team (${team})! Please choose different teams for a fair competition.`,
        type: "error",
      });
      setTimeout(() => {
        setToast(null);
      }, 5000);
    });

    // Room Matchmaking Sockets
    socket.on("matchFound", ({ roomId, isCustom, gameMode, regionFilter, difficulty, startingHP, targetScore, timeLimit }) => {
      setScreen("ARENA");
      setIsSearching(false);
      setIsSearchingRanked(false);
      setIsRematchRejected(false);
      setRematchVotes([]);
      setIsCustomRoom(!!isCustom);
      if (isCustom) {
        setCustomSettings({
          gameMode: gameMode || "classic",
          regionFilter: regionFilter || "all",
          difficulty: difficulty || "all",
          startingHP: startingHP !== undefined ? startingHP : 5000,
          targetScore: targetScore !== undefined ? targetScore : 3,
          timeLimit: timeLimit !== undefined ? timeLimit : 30
        });
      } else {
        setCustomSettings({
          gameMode: 'classic',
          regionFilter: 'all',
          difficulty: 'all',
          startingHP: 5000,
          targetScore: 3,
          timeLimit: 30
        });
      }
      addLog(`🎯 Match found! Entered arena room: ${roomId}`, true);
    });

    socket.on("customRoomCreated", ({ roomCode, gameMode, regionFilter, difficulty, startingHP, targetScore, timeLimit }) => {
      setCustomRoomCode(roomCode);
      setCustomSettings({
        gameMode: gameMode || "classic",
        regionFilter: regionFilter || "all",
        difficulty: difficulty || "all",
        startingHP: startingHP !== undefined ? startingHP : 5000,
        targetScore: targetScore !== undefined ? targetScore : 3,
        timeLimit: timeLimit !== undefined ? timeLimit : 30
      });
      setIsCustomRoom(true);
    });

    socket.on("rankedMatchmakingStarted", () => {
      setIsSearchingRanked(true);
    });

    socket.on("rankedMatchmakingCancelled", () => {
      setIsSearchingRanked(false);
    });

    socket.on("matchmakingError", (message) => {
      setToast({ message, type: "error" });
      setIsSearchingRanked(false);
      setTimeout(() => {
        setToast(null);
      }, 5000);
    });

    socket.on("opponentLeft", () => {
      setIsRematchRejected(true);
      // Only auto-redirect if NOT currently looking at the final victory screen, so they can leave at their own pace
      if (!matchWinnerRef.current) {
        setToast({
          message:
            "⚠️ Opponent has left the room. Redirecting to the Main Menu...",
          type: "error",
        });
        setTimeout(() => {
          setToast(null);
          setScreen("MENU");
          setIsRematchRejected(false);
          setMatchWinner(null);
          setRoundResult(null);
          setGameState({ active: false, team1: null, team2: null });
          setIsCustomRoom(false);
          setCustomRoomCode("");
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
      if (socket) {
        socket.disconnect();
      }
    };
  }, [isAuthActive]); // Persistent socket lifecycle: do not disconnect during MENU/ARENA transitions!

  const startMatchmaking = () => {
    setIsSearching(true);
    socket.emit("joinQuickMatch");
    addLog("🔍 Matchmaking started: Searching for an arena opponent...", true);
  };

  const cancelMatchmaking = () => {
    setIsSearching(false);
    socket.emit("leaveQueue");
    addLog("🚫 Matchmaking cancelled.", true);
  };

  const startRankedMatchmaking = () => {
    setIsSearchingRanked(true);
    socket.emit("joinRankedMatch");
    addLog("🏆 Ranked Matchmaking started: Searching for a balanced arena opponent...", true);
  };

  const cancelRankedMatchmaking = () => {
    setIsSearchingRanked(false);
    socket.emit("leaveRankedQueue");
    addLog("🚫 Ranked Matchmaking cancelled.", true);
  };

  const createCustomRoom = (gameMode, regionFilter, difficulty, startingHP, targetScore, timeLimit) => {
    socket.emit("createCustomRoom", { gameMode, regionFilter, difficulty, startingHP, targetScore, timeLimit });
    addLog(`🔑 Creating custom lobby... Mode=${gameMode}, Region=${regionFilter}, Difficulty=${difficulty}, StartingHP=${startingHP}, TargetScore=${targetScore}, TimeLimit=${timeLimit}`, true);
  };

  const joinCustomRoom = (roomCode) => {
    socket.emit("joinCustomRoom", { roomCode });
    addLog(`🔑 Joining custom lobby: ${roomCode}`, true);
  };

  const leaveArena = () => {
    socket.emit("leaveRoom");
    setScreen("MENU");
    setMatchWinner(null);
    setRoundResult(null);
    setGameState({ active: false, team1: null, team2: null });
    setIsRematchRejected(false);
    setRematchVotes([]);
    setIsCustomRoom(false);
    setCustomRoomCode("");
    addLog("🚪 Left the game arena. Returning to Main Menu.", true);
  };

  const requestRematch = () => {
    socket.emit("requestRematch");
  };

  const submitTeam = (team) => {
    socket.emit("submitTeam", team);
  };

  const setName = (newName) => {
    socket.emit("setPlayerName", newName);
  };

  const submitGuess = (guess) => {
    socket.emit("submitGuess", guess);
  };

  const skipRound = () => {
    socket.emit("skipRound");
  };

  const computeIsSelfLocked = () => {
    return pendingTeams.includes(selfName);
  };

  // Auth helper triggers consumed by AuthScreen
  const loginUser = (userData) => {
    setUser(userData);
    setIsGuestSession(false);
    setScreen("MENU");
  };

  const loginAsGuest = (nickname, turnstileToken) => {
    setUser(null);
    setIsGuestSession(true);
    setSelfName(nickname);
    sessionStorage.setItem("crossteam_clash_guest_name", nickname);
    if (turnstileToken) {
      sessionStorage.setItem("crossteam_clash_turnstile_token", turnstileToken);
    }
    setScreen("MENU");
  };

  const logoutUser = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setUser(null);
      setIsGuestSession(false);
      sessionStorage.removeItem("crossteam_clash_guest_name");
      sessionStorage.removeItem("crossteam_clash_turnstile_token");
      setScreen("AUTH");
      // Reset all game boards
      setMatchWinner(null);
      setRoundResult(null);
      setGameState({ active: false, team1: null, team2: null });
    } catch (err) {
      console.error("[Auth] Error logging out:", err);
    }
  };

  const deleteAccount = async () => {
    try {
      const res = await fetch("/api/auth/delete-account", { method: "DELETE" });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.message || "Failed to delete account.");
      }
      setUser(null);
      setIsGuestSession(false);
      setScreen("AUTH");
      // Reset all game boards
      setMatchWinner(null);
      setRoundResult(null);
      setGameState({ active: false, team1: null, team2: null });
    } catch (err) {
      console.error("[Auth] Error deleting account:", err);
      throw err;
    }
  };

  return {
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
    setMatchWinner,
    toast,
    setToast,
    rematchVotes,
    setRematchVotes,
    isRematchRejected,
    setIsRematchRejected,
    startMatchmaking,
    cancelMatchmaking,
    startRankedMatchmaking,
    cancelRankedMatchmaking,
    createCustomRoom,
    joinCustomRoom,
    leaveArena,
    requestRematch,
    submitTeam,
    setName,
    submitGuess,
    skipRound,
    isSelfLocked: computeIsSelfLocked(),
    // Custom Lobby variables
    isCustomRoom,
    customRoomCode,
    customSettings,
    setCustomRoomCode,
    // Auth variables
    user,
    authLoading,
    isGuestSession,
    loginUser,
    loginAsGuest,
    logoutUser,
    deleteAccount,
  };
}
