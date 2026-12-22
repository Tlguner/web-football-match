import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { Socket } from "socket.io-client";
import {
  createMultiplayerSocket,
  normalizeSearch,
  type AutocompletePlayer,
  type AutocompleteTeam,
  type ChatMessagePayload,
  type CustomRoomCreatedPayload,
  type MatchFoundPayload,
  type PlayerIdentityPayload,
  type RoomPlayerEntry,
  type RoundOverPayload,
  type RoundStartedPayload,
} from "../../src/api/multiplayerSocket";
import { GameTopBar, TeamMatchupCard, TimerBar } from "../../src/components/GameUI";
import { useAuth } from "../../src/context/AuthContext";
import { colors, radii, spacing } from "../../src/theme/theme";
import { maybeShowInterstitial } from "../../src/services/ads";
import { sounds } from "../../src/utils/sounds";

type ScreenMode = "HUB" | "SEARCHING" | "CUSTOM_WAITING" | "ARENA";
type SearchKind = "quick" | "ranked";
type ArenaSubPhase = "TEAM_SELECT" | "ROUND_ACTIVE" | "ROUND_OVER" | "MATCH_OVER";

const QUICK_CLUBS = [
  "Real Madrid",
  "Barcelona",
  "Chelsea",
  "Arsenal",
  "Liverpool",
  "Bayern Munich",
  "Juventus",
  "AC Milan",
  "Paris Saint-Germain Football Club",
];

function shortClubLabel(name: string): string {
  if (name.includes("Paris Saint-Germain")) return "PSG";
  if (name.includes("Manchester United")) return "Man Utd";
  if (name.includes("Manchester City")) return "Man City";
  if (name.includes("Internazionale")) return "Inter";
  if (name.includes("Atlético")) return "Atletico";
  return name;
}

export default function MultiplayerScreen() {
  const router = useRouter();
  const { user, isGuest, refreshProfile } = useAuth();

  const socketRef = useRef<Socket | null>(null);
  const searchClockRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const intermissionRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mySocketIdRef = useRef<string | null>(null);
  const myNameRef = useRef<string>(user?.username || "");
  const refreshProfileRef = useRef(refreshProfile);
  refreshProfileRef.current = refreshProfile;

  const userId = user?.id ?? null;

  // Connection & Global State
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [connError, setConnError] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState(0);
  const [identity, setIdentity] = useState<PlayerIdentityPayload | null>(null);

  // Autocomplete DBs pushed by server on connect
  const [allTeams, setAllTeams] = useState<AutocompleteTeam[]>([]);
  const [allPlayers, setAllPlayers] = useState<AutocompletePlayer[]>([]);

  // Screen & Queue State
  const [mode, setMode] = useState<ScreenMode>("HUB");
  const [searchKind, setSearchKind] = useState<SearchKind>("quick");
  const [searchElapsed, setSearchElapsed] = useState(0);

  // Custom Room Builder / Join State
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customMode, setCustomMode] = useState<"classic" | "survival">("classic");
  const [customTarget, setCustomTarget] = useState(3);
  const [customHP, setCustomHP] = useState(5000);
  const [customTime, setCustomTime] = useState(30);
  const [customRegion, setCustomRegion] = useState<"all" | "europe" | "asia" | "americas">("all");
  const [customDiff, setCustomDiff] = useState<"all" | "famous" | "elite">("all");
  const [joinCode, setJoinCode] = useState("");
  const [createdRoom, setCreatedRoom] = useState<CustomRoomCreatedPayload | null>(null);

  // Live Arena State
  const [matchConfig, setMatchConfig] = useState<MatchFoundPayload | null>(null);
  const [arenaSubPhase, setArenaSubPhase] = useState<ArenaSubPhase>("TEAM_SELECT");
  const [roomPlayers, setRoomPlayers] = useState<RoomPlayerEntry[]>([]);
  const [lockedNames, setLockedNames] = useState<string[]>([]);
  const [lobbyTimer, setLobbyTimer] = useState(30);
  const [roundTimer, setRoundTimer] = useState(30);
  const [roundInfo, setRoundInfo] = useState<RoundStartedPayload | null>(null);
  const [roundResult, setRoundResult] = useState<RoundOverPayload | null>(null);
  const [skipVotes, setSkipVotes] = useState({ votes: 0, required: 2 });
  const [hasVotedSkip, setHasVotedSkip] = useState(false);
  const [rematchVotes, setRematchVotes] = useState<string[]>([]);
  const [opponentLeft, setOpponentLeft] = useState(false);

  // Inputs & Feedback
  const [teamQuery, setTeamQuery] = useState("");
  const [guessQuery, setGuessQuery] = useState("");
  const [wrongGuessMsg, setWrongGuessMsg] = useState<string | null>(null);
  const [systemFeed, setSystemFeed] = useState<ChatMessagePayload[]>([]);
  const [showAllAnswers, setShowAllAnswers] = useState(false);

  const stopSearchClock = useCallback(() => {
    if (searchClockRef.current) {
      clearInterval(searchClockRef.current);
      searchClockRef.current = null;
    }
  }, []);

  const resetArenaState = useCallback(() => {
    if (intermissionRef.current) {
      clearTimeout(intermissionRef.current);
      intermissionRef.current = null;
    }
    setMatchConfig(null);
    setArenaSubPhase("TEAM_SELECT");
    setRoomPlayers([]);
    setLockedNames([]);
    setLobbyTimer(30);
    setRoundTimer(30);
    setRoundInfo(null);
    setRoundResult(null);
    setSkipVotes({ votes: 0, required: 2 });
    setHasVotedSkip(false);
    setRematchVotes([]);
    setOpponentLeft(false);
    setTeamQuery("");
    setGuessQuery("");
    setWrongGuessMsg(null);
    setSystemFeed([]);
    setShowAllAnswers(false);
    setCreatedRoom(null);
  }, []);

  const connectSocket = useCallback(async () => {
    if (isGuest || !userId) {
      setConnecting(false);
      setConnError("Online multiplayer requires a free account.");
      return;
    }

    if (socketRef.current) {
      socketRef.current.removeAllListeners();
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    setConnecting(true);
    setConnError(null);

    try {
      const sock = await createMultiplayerSocket();
      socketRef.current = sock;

      sock.on("connect", () => {
        mySocketIdRef.current = sock.id || null;
        setConnected(true);
        setConnecting(false);
        setConnError(null);
      });

      sock.on("connect_error", (err) => {
        setConnected(false);
        setConnecting(false);
        setConnError(err.message || "Could not connect to multiplayer server.");
      });

      sock.on("disconnect", () => {
        setConnected(false);
      });

      sock.on("playerIdentity", (payload: PlayerIdentityPayload) => {
        mySocketIdRef.current = payload.socketId;
        myNameRef.current = payload.name;
        setIdentity(payload);
      });

      sock.on("globalPlayersUpdated", (list: RoomPlayerEntry[]) => {
        setOnlineCount(Array.isArray(list) ? list.length : 0);
      });

      sock.on("allTeams", (teams: AutocompleteTeam[]) => {
        if (Array.isArray(teams)) setAllTeams(teams);
      });

      sock.on("allPlayers", (playersList: AutocompletePlayer[]) => {
        if (Array.isArray(playersList)) setAllPlayers(playersList);
      });

      sock.on("matchmakingError", (msg: string) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        Alert.alert("Multiplayer", msg);
      });

      sock.on("customRoomCreated", (payload: CustomRoomCreatedPayload) => {
        setCreatedRoom(payload);
        setShowCustomForm(false);
        setMode("CUSTOM_WAITING");
      });

      sock.on("matchFound", (payload: MatchFoundPayload) => {
        stopSearchClock();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        sounds.streak();
        resetArenaState();
        setMatchConfig(payload);
        setArenaSubPhase("TEAM_SELECT");
        setMode("ARENA");
      });

      sock.on("playersUpdated", (list: RoomPlayerEntry[]) => {
        if (Array.isArray(list)) setRoomPlayers(list);
      });

      sock.on("pendingTeamsUpdated", (names: string[]) => {
        setLockedNames(Array.isArray(names) ? names : []);
      });

      sock.on("lobbyTimerUpdate", (sec: number) => {
        setLobbyTimer(sec);
      });

      sock.on("sameTeamSelected", ({ team }: { team: string }) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        Alert.alert(
          "Same Club Selected",
          `Both players picked ${team}. Choose a different club and lock in again.`
        );
        setTeamQuery("");
      });

      sock.on("noMatchingPlayers", ({ team1, team2 }: { team1: string; team2: string }) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        Alert.alert(
          "No Common Players",
          `No players in the database played for both ${team1} and ${team2}. Pick new clubs!`
        );
        setTeamQuery("");
      });

      sock.on("roundStarted", (payload: RoundStartedPayload) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        setRoundInfo(payload);
        setRoundResult(null);
        setGuessQuery("");
        setWrongGuessMsg(null);
        setHasVotedSkip(false);
        setShowAllAnswers(false);
        setArenaSubPhase("ROUND_ACTIVE");
      });

      sock.on("timerUpdate", (sec: number) => {
        setRoundTimer(sec);
      });

      sock.on("incorrectGuess", (guess: string) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        sounds.wrong();
        setWrongGuessMsg(`"${guess}" didn't play for both clubs — try again!`);
        setGuessQuery("");
      });

      sock.on("skipVoteUpdate", (payload: { votes: number; required: number }) => {
        setSkipVotes(payload);
      });

      sock.on("roundOver", (payload: RoundOverPayload) => {
        setRoundResult(payload);
        setShowAllAnswers(false);
        if (payload.isMatchWon) {
          setArenaSubPhase("MATCH_OVER");
          const iWon = payload.winner === myNameRef.current;
          Haptics.notificationAsync(
            iWon
              ? Haptics.NotificationFeedbackType.Success
              : Haptics.NotificationFeedbackType.Error
          ).catch(() => {});
          if (iWon) sounds.levelUp();
          else sounds.wrong();
          refreshProfileRef.current().catch(() => {});
          maybeShowInterstitial();
        } else {
          setArenaSubPhase("ROUND_OVER");
          if (payload.reason === "win") {
            if (payload.winner === myNameRef.current) sounds.correct();
            else sounds.wrong();
          } else if (payload.reason === "timeout") {
            sounds.timeout();
          }
          if (intermissionRef.current) clearTimeout(intermissionRef.current);
          intermissionRef.current = setTimeout(() => {
            setArenaSubPhase((curr) => (curr === "ROUND_OVER" ? "TEAM_SELECT" : curr));
            setTeamQuery("");
          }, 4800);
        }
      });

      sock.on("rematchVoteUpdate", ({ votes }: { votes: string[] }) => {
        setRematchVotes(Array.isArray(votes) ? votes : []);
      });

      sock.on("rematchStarted", () => {
        if (intermissionRef.current) {
          clearTimeout(intermissionRef.current);
          intermissionRef.current = null;
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setRoundResult(null);
        setRoundInfo(null);
        setRematchVotes([]);
        setLockedNames([]);
        setTeamQuery("");
        setGuessQuery("");
        setWrongGuessMsg(null);
        setOpponentLeft(false);
        setArenaSubPhase("TEAM_SELECT");
      });

      sock.on("rematchRejected", () => {
        setOpponentLeft(true);
      });

      sock.on("opponentLeft", () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        setOpponentLeft(true);
      });

      sock.on("chatMessage", (msg: ChatMessagePayload) => {
        setSystemFeed((prev) => [msg, ...prev].slice(0, 6));
      });
    } catch (err) {
      setConnecting(false);
      setConnError(err instanceof Error ? err.message : "Failed to initialize socket.");
    }
  }, [isGuest, resetArenaState, stopSearchClock, userId]);

  useEffect(() => {
    connectSocket();
    return () => {
      stopSearchClock();
      if (intermissionRef.current) {
        clearTimeout(intermissionRef.current);
        intermissionRef.current = null;
      }
      if (socketRef.current) {
        socketRef.current.emit("leaveRoom");
        socketRef.current.emit("leaveQueue");
        socketRef.current.emit("leaveRankedQueue");
        socketRef.current.removeAllListeners();
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [connectSocket, stopSearchClock]);

  // Autocomplete filtered suggestions
  const filteredTeams = useMemo(() => {
    const q = normalizeSearch(teamQuery);
    if (q.length < 2) return [];
    const results: AutocompleteTeam[] = [];
    for (let i = 0; i < allTeams.length && results.length < 6; i++) {
      if (normalizeSearch(allTeams[i].name).includes(q)) {
        results.push(allTeams[i]);
      }
    }
    return results;
  }, [teamQuery, allTeams]);

  const filteredPlayers = useMemo(() => {
    const q = normalizeSearch(guessQuery);
    if (q.length < 2) return [];
    const results: AutocompletePlayer[] = [];
    for (let i = 0; i < allPlayers.length && results.length < 6; i++) {
      if (normalizeSearch(allPlayers[i].name).includes(q)) {
        results.push(allPlayers[i]);
      }
    }
    return results;
  }, [guessQuery, allPlayers]);

  const startQueue = (kind: SearchKind) => {
    if (!socketRef.current || !connected) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setSearchKind(kind);
    setSearchElapsed(0);
    setMode("SEARCHING");
    stopSearchClock();
    searchClockRef.current = setInterval(() => {
      setSearchElapsed((s) => s + 1);
    }, 1000);
    socketRef.current.emit(kind === "ranked" ? "joinRankedMatch" : "joinQuickMatch");
  };

  const cancelQueue = () => {
    stopSearchClock();
    if (socketRef.current) {
      socketRef.current.emit(searchKind === "ranked" ? "leaveRankedQueue" : "leaveQueue");
    }
    setMode("HUB");
  };

  const handleCreateCustomRoom = () => {
    if (!socketRef.current || !connected) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    socketRef.current.emit("createCustomRoom", {
      gameMode: customMode,
      regionFilter: customRegion,
      difficulty: customDiff,
      startingHP: customHP,
      targetScore: customTarget,
      timeLimit: customTime,
    });
  };

  const handleJoinCustomRoom = () => {
    const clean = joinCode.trim().toUpperCase();
    if (!clean || clean.length < 4) {
      Alert.alert("Room Code", "Enter a valid 5-character room code.");
      return;
    }
    if (!socketRef.current || !connected) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    socketRef.current.emit("joinCustomRoom", { roomCode: clean });
  };

  const handleLeaveArena = () => {
    if (socketRef.current) {
      socketRef.current.emit("leaveRoom");
    }
    resetArenaState();
    setMode("HUB");
  };

  const handleBack = () => {
    if (mode === "SEARCHING") {
      cancelQueue();
      return;
    }
    if (mode === "CUSTOM_WAITING") {
      handleLeaveArena();
      return;
    }
    if (mode === "ARENA") {
      if (arenaSubPhase === "MATCH_OVER" || opponentLeft) {
        handleLeaveArena();
        return;
      }
      Alert.alert("Leave Match?", "Leaving an active match forfeits the arena.", [
        { text: "Stay", style: "cancel" },
        { text: "Leave Match", style: "destructive", onPress: handleLeaveArena },
      ]);
      return;
    }
    router.back();
  };

  const submitTeam = (clubName: string) => {
    const clean = clubName.trim();
    if (!clean || !socketRef.current) return;
    Haptics.selectionAsync().catch(() => {});
    socketRef.current.emit("submitTeam", clean);
    setTeamQuery("");
  };

  const submitGuess = (playerName: string) => {
    const clean = playerName.trim();
    if (!clean || !socketRef.current) return;
    Haptics.selectionAsync().catch(() => {});
    setWrongGuessMsg(null);
    socketRef.current.emit("submitGuess", clean);
  };

  const myName = identity?.name || user?.username || "";
  const iLockedTeam = lockedNames.includes(myName);
  const mySocketId = mySocketIdRef.current || "";
  const iVotedRematch = rematchVotes.includes(mySocketId);
  const isSurvival = matchConfig?.gameMode === "survival";
  const maxRoundTime = matchConfig?.timeLimit || 30;
  const targetGoals = matchConfig?.targetScore || 3;
  const startingHP = matchConfig?.startingHP || 5000;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <GameTopBar
            title="1v1 MULTIPLAYER"
            subtitle={
              mode === "ARENA"
                ? matchConfig?.isCustom
                  ? isSurvival
                    ? "CUSTOM SURVIVAL"
                    : `CUSTOM · FIRST TO ${targetGoals}`
                  : searchKind === "ranked"
                    ? "OFFICIAL RANKED ARENA"
                    : "QUICK MATCH ARENA"
                : connected
                  ? `${onlineCount} online now`
                  : connecting
                    ? "Connecting..."
                    : "Offline"
            }
            onBack={handleBack}
            right={
              <View
                style={[
                  styles.statusDotPill,
                  {
                    backgroundColor: connected ? colors.primarySoft : colors.dangerSoft,
                  },
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: connected ? colors.primary : colors.danger },
                  ]}
                />
                <Text
                  style={[
                    styles.statusDotText,
                    { color: connected ? colors.primary : colors.danger },
                  ]}
                >
                  {connected ? "LIVE" : "OFF"}
                </Text>
              </View>
            }
          />

          {/* Connection Error Box */}
          {connError && (
            <View style={styles.errorCard}>
              <Ionicons name="wifi-outline" size={24} color={colors.danger} />
              <Text style={styles.errorTitle}>{connError}</Text>
              {!isGuest && (
                <Pressable style={styles.primaryBtn} onPress={connectSocket}>
                  <Text style={styles.primaryBtnText}>Reconnect</Text>
                </Pressable>
              )}
            </View>
          )}

          {/* ─── PHASE 1: HUB ─── */}
          {mode === "HUB" && !connError && (
            <View style={styles.sectionGap}>
              {connecting ? (
                <View style={styles.loaderBox}>
                  <ActivityIndicator size="large" color={colors.info} />
                  <Text style={styles.loaderText}>Connecting to live arena...</Text>
                </View>
              ) : (
                <>
                  {/* Quick Match */}
                  <Pressable
                    style={({ pressed }) => [styles.modeCard, pressed && styles.pressed]}
                    onPress={() => startQueue("quick")}
                  >
                    <View style={[styles.modeIcon, { backgroundColor: colors.primarySoft }]}>
                      <Ionicons name="flash" size={24} color={colors.primary} />
                    </View>
                    <View style={styles.modeBody}>
                      <Text style={styles.modeTitle}>Quick Match</Text>
                      <Text style={styles.modeSub}>
                        Casual 1v1 · First to 3 goals · Bot fallback after 30s
                      </Text>
                    </View>
                    <Ionicons name="play-circle" size={28} color={colors.primary} />
                  </Pressable>

                  {/* Ranked Match */}
                  <Pressable
                    style={({ pressed }) => [
                      styles.modeCard,
                      styles.rankedCard,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => startQueue("ranked")}
                  >
                    <View style={[styles.modeIcon, { backgroundColor: colors.secondarySoft }]}>
                      <Ionicons name="trophy" size={24} color={colors.secondary} />
                    </View>
                    <View style={styles.modeBody}>
                      <View style={styles.titleRow}>
                        <Text style={styles.modeTitle}>Ranked Match</Text>
                        <View style={styles.mmrPill}>
                          <Text style={styles.mmrPillText}>
                            {identity?.mmr ?? user?.mmr ?? 1000} MMR
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.modeSub}>
                        +25 Win / -15 Loss · {identity?.league ?? user?.league ?? "Bronze V"}
                      </Text>
                    </View>
                    <Ionicons name="play-circle" size={28} color={colors.secondary} />
                  </Pressable>

                  {/* Join Custom Room */}
                  <View style={styles.panelCard}>
                    <Text style={styles.panelTitle}>JOIN PRIVATE ROOM</Text>
                    <View style={styles.joinRow}>
                      <TextInput
                        style={styles.codeInput}
                        value={joinCode}
                        onChangeText={(t) => setJoinCode(t.toUpperCase())}
                        placeholder="ROOM CODE (E.G. X4K9P)"
                        placeholderTextColor={colors.textDim}
                        autoCapitalize="characters"
                        maxLength={6}
                      />
                      <Pressable style={styles.joinBtn} onPress={handleJoinCustomRoom}>
                        <Text style={styles.joinBtnText}>Join</Text>
                      </Pressable>
                    </View>
                  </View>

                  {/* Create Custom Room Accordion */}
                  <View style={styles.panelCard}>
                    <Pressable
                      style={styles.accordionHeader}
                      onPress={() => setShowCustomForm((prev) => !prev)}
                    >
                      <View style={styles.titleRow}>
                        <Ionicons name="options-outline" size={18} color={colors.info} />
                        <Text style={styles.panelTitle}>CREATE CUSTOM ROOM</Text>
                      </View>
                      <Ionicons
                        name={showCustomForm ? "chevron-up" : "chevron-down"}
                        size={18}
                        color={colors.textMuted}
                      />
                    </Pressable>

                    {showCustomForm && (
                      <View style={styles.customForm}>
                        <Text style={styles.fieldLabel}>Game Mode</Text>
                        <View style={styles.chipRow}>
                          {(["classic", "survival"] as const).map((gm) => (
                            <Pressable
                              key={gm}
                              style={[
                                styles.chip,
                                customMode === gm && styles.chipActive,
                              ]}
                              onPress={() => setCustomMode(gm)}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  customMode === gm && styles.chipTextActive,
                                ]}
                              >
                                {gm === "classic" ? "Classic (Goals)" : "Survival (HP)"}
                              </Text>
                            </Pressable>
                          ))}
                        </View>

                        {customMode === "classic" ? (
                          <>
                            <Text style={styles.fieldLabel}>Target Score</Text>
                            <View style={styles.chipRow}>
                              {[3, 5, 7].map((val) => (
                                <Pressable
                                  key={val}
                                  style={[
                                    styles.chip,
                                    customTarget === val && styles.chipActive,
                                  ]}
                                  onPress={() => setCustomTarget(val)}
                                >
                                  <Text
                                    style={[
                                      styles.chipText,
                                      customTarget === val && styles.chipTextActive,
                                    ]}
                                  >
                                    {val} Goals
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          </>
                        ) : (
                          <>
                            <Text style={styles.fieldLabel}>Starting HP</Text>
                            <View style={styles.chipRow}>
                              {[3000, 5000, 8000].map((val) => (
                                <Pressable
                                  key={val}
                                  style={[
                                    styles.chip,
                                    customHP === val && styles.chipActive,
                                  ]}
                                  onPress={() => setCustomHP(val)}
                                >
                                  <Text
                                    style={[
                                      styles.chipText,
                                      customHP === val && styles.chipTextActive,
                                    ]}
                                  >
                                    {val} HP
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          </>
                        )}

                        <Text style={styles.fieldLabel}>Round Timer</Text>
                        <View style={styles.chipRow}>
                          {[20, 30, 45].map((sec) => (
                            <Pressable
                              key={sec}
                              style={[
                                styles.chip,
                                customTime === sec && styles.chipActive,
                              ]}
                              onPress={() => setCustomTime(sec)}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  customTime === sec && styles.chipTextActive,
                                ]}
                              >
                                {sec}s
                              </Text>
                            </Pressable>
                          ))}
                        </View>

                        <Text style={styles.fieldLabel}>Region Filter</Text>
                        <View style={styles.chipRow}>
                          {(["all", "europe", "asia", "americas"] as const).map((r) => (
                            <Pressable
                              key={r}
                              style={[
                                styles.chip,
                                customRegion === r && styles.chipActive,
                              ]}
                              onPress={() => setCustomRegion(r)}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  customRegion === r && styles.chipTextActive,
                                ]}
                              >
                                {r.toUpperCase()}
                              </Text>
                            </Pressable>
                          ))}
                        </View>

                        <Text style={styles.fieldLabel}>Player Pool</Text>
                        <View style={styles.chipRow}>
                          {(["all", "famous", "elite"] as const).map((d) => (
                            <Pressable
                              key={d}
                              style={[
                                styles.chip,
                                customDiff === d && styles.chipActive,
                              ]}
                              onPress={() => setCustomDiff(d)}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  customDiff === d && styles.chipTextActive,
                                ]}
                              >
                                {d.toUpperCase()}
                              </Text>
                            </Pressable>
                          ))}
                        </View>

                        <Pressable
                          style={styles.primaryBtn}
                          onPress={handleCreateCustomRoom}
                        >
                          <Ionicons name="add-circle-outline" size={18} color={colors.bgDark} />
                          <Text style={styles.primaryBtnText}>Create Room & Get Code</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                </>
              )}
            </View>
          )}

          {/* ─── PHASE 2: SEARCHING QUEUE ─── */}
          {mode === "SEARCHING" && (
            <View style={styles.centerCard}>
              <ActivityIndicator
                size="large"
                color={searchKind === "ranked" ? colors.secondary : colors.primary}
              />
              <Text style={styles.centerTitle}>
                {searchKind === "ranked"
                  ? "Searching Ranked Opponent..."
                  : "Finding Quick Match..."}
              </Text>
              <Text style={styles.elapsedClock}>
                {String(Math.floor(searchElapsed / 60)).padStart(2, "0")}:
                {String(searchElapsed % 60).padStart(2, "0")}
              </Text>
              <Text style={styles.centerHint}>
                {searchKind === "ranked"
                  ? "Matching near your MMR. If no player joins within 45s, a ranked Bot steps in."
                  : "If no player joins within 30s, you will automatically face a Bot coach!"}
              </Text>
              <Pressable style={styles.dangerOutlineBtn} onPress={cancelQueue}>
                <Text style={styles.dangerOutlineText}>Cancel Search</Text>
              </Pressable>
            </View>
          )}

          {/* ─── PHASE 3: CUSTOM ROOM WAITING ─── */}
          {mode === "CUSTOM_WAITING" && createdRoom && (
            <View style={styles.centerCard}>
              <Text style={styles.eyebrow}>PRIVATE ROOM READY</Text>
              <Text style={styles.giantCode}>{createdRoom.roomCode}</Text>
              <Text style={styles.centerHint}>
                Share this code with your friend (Web or Mobile) to start the match!
              </Text>
              <Pressable
                style={styles.primaryBtn}
                onPress={() =>
                  Share.share({
                    message: `⚽ Join my CrossTeam Clash 1v1 room!\nRoom Code: ${createdRoom.roomCode}\nhttps://crossteam-clash.onrender.com`,
                  }).catch(() => {})
                }
              >
                <Ionicons name="share-outline" size={18} color={colors.bgDark} />
                <Text style={styles.primaryBtnText}>Share Room Code</Text>
              </Pressable>
              <Pressable style={styles.dangerOutlineBtn} onPress={handleLeaveArena}>
                <Text style={styles.dangerOutlineText}>Close Room</Text>
              </Pressable>
            </View>
          )}

          {/* ─── PHASE 4: LIVE 1v1 ARENA ─── */}
          {mode === "ARENA" && (
            <View style={styles.sectionGap}>
              {/* Live Scoreboard */}
              <View style={styles.scoreboard}>
                {roomPlayers.map((p, idx) => {
                  const isMe = p.id === mySocketId || p.name === myName;
                  const hpPct = isSurvival
                    ? Math.max(0, Math.min(100, (p.score / startingHP) * 100))
                    : 0;
                  return (
                    <View
                      key={p.id || idx}
                      style={[styles.scoreCol, isMe && styles.scoreColSelf]}
                    >
                      <Text style={styles.scorePlayerName} numberOfLines={1}>
                        {p.name} {isMe ? "(You)" : ""}
                      </Text>
                      <Text
                        style={[
                          styles.scoreBig,
                          { color: isMe ? colors.primary : colors.secondary },
                        ]}
                      >
                        {isSurvival ? `${p.score} HP` : p.score}
                      </Text>
                      {isSurvival && (
                        <View style={styles.hpTrack}>
                          <View style={[styles.hpFill, { width: `${hpPct}%` }]} />
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>

              {/* Opponent Left Notice */}
              {opponentLeft && (
                <View style={styles.opponentLeftBanner}>
                  <Ionicons name="exit-outline" size={18} color={colors.danger} />
                  <Text style={styles.opponentLeftText}>
                    Your opponent left the arena.
                  </Text>
                  <Pressable style={styles.leaveSmallBtn} onPress={handleLeaveArena}>
                    <Text style={styles.leaveSmallText}>Back to Hub</Text>
                  </Pressable>
                </View>
              )}

              {/* SUB-PHASE A: TEAM SELECTION */}
              {arenaSubPhase === "TEAM_SELECT" && !opponentLeft && (
                <View style={styles.panelCard}>
                  <TimerBar seconds={lobbyTimer} maxSeconds={30} />
                  <Text style={styles.panelHeading}>Pick Your Club</Text>
                  <Text style={styles.panelSub}>
                    Each player secretly locks in 1 club. Then race to name a player who
                    played for both!
                  </Text>

                  <View style={styles.lockRow}>
                    {roomPlayers.map((p) => {
                      const ready = lockedNames.includes(p.name);
                      return (
                        <View
                          key={p.id}
                          style={[
                            styles.lockBadge,
                            ready ? styles.lockBadgeReady : styles.lockBadgeWait,
                          ]}
                        >
                          <Ionicons
                            name={ready ? "checkmark-circle" : "hourglass-outline"}
                            size={14}
                            color={ready ? colors.primary : colors.textMuted}
                          />
                          <Text style={styles.lockBadgeText} numberOfLines={1}>
                            {p.name}: {ready ? "Locked" : "Choosing..."}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  {iLockedTeam ? (
                    <View style={styles.waitingLockBox}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={styles.waitingLockText}>
                        Club locked! Waiting for opponent...
                      </Text>
                    </View>
                  ) : (
                    <>
                      <TextInput
                        style={styles.searchInput}
                        value={teamQuery}
                        onChangeText={setTeamQuery}
                        placeholder="Search any club (e.g. Real Madrid, Chelsea)..."
                        placeholderTextColor={colors.textDim}
                        autoCorrect={false}
                      />

                      {filteredTeams.length > 0 && (
                        <View style={styles.dropdown}>
                          {filteredTeams.map((t) => (
                            <Pressable
                              key={`${t.name}-${t.league}`}
                              style={styles.dropdownItem}
                              onPress={() => submitTeam(t.name)}
                            >
                              <Text style={styles.dropdownTitle}>{t.name}</Text>
                              {t.league ? (
                                <Text style={styles.dropdownMeta}>{t.league}</Text>
                              ) : null}
                            </Pressable>
                          ))}
                        </View>
                      )}

                      <Text style={styles.quickLabel}>QUICK PICKS</Text>
                      <View style={styles.quickWrap}>
                        {QUICK_CLUBS.map((club) => (
                          <Pressable
                            key={club}
                            style={styles.quickChip}
                            onPress={() => submitTeam(club)}
                          >
                            <Text style={styles.quickChipText}>
                              {shortClubLabel(club)}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}
                </View>
              )}

              {/* SUB-PHASE B: ACTIVE GUESSING ROUND */}
              {arenaSubPhase === "ROUND_ACTIVE" && roundInfo && !opponentLeft && (
                <View style={styles.sectionGap}>
                  <TimerBar seconds={roundTimer} maxSeconds={maxRoundTime} />
                  <TeamMatchupCard
                    team1={{ id: 1, name: roundInfo.team1 }}
                    team2={{ id: 2, name: roundInfo.team2 }}
                    prompt={`${roundInfo.matchCount} VALID PLAYERS — FIRST TO GUESS WINS!`}
                  />

                  <View style={styles.panelCard}>
                    <TextInput
                      style={styles.searchInput}
                      value={guessQuery}
                      onChangeText={(t) => {
                        setGuessQuery(t);
                        if (wrongGuessMsg) setWrongGuessMsg(null);
                      }}
                      placeholder="Type a footballer's name..."
                      placeholderTextColor={colors.textDim}
                      autoCorrect={false}
                      returnKeyType="send"
                      onSubmitEditing={() => submitGuess(guessQuery)}
                    />

                    {wrongGuessMsg && (
                      <Text style={styles.wrongGuessText}>{wrongGuessMsg}</Text>
                    )}

                    {filteredPlayers.length > 0 && (
                      <View style={styles.dropdown}>
                        {filteredPlayers.map((p) => (
                          <Pressable
                            key={p.name}
                            style={styles.dropdownItem}
                            onPress={() => submitGuess(p.name)}
                          >
                            <Text style={styles.dropdownTitle}>{p.name}</Text>
                            <Ionicons
                              name="send"
                              size={14}
                              color={colors.primary}
                            />
                          </Pressable>
                        ))}
                      </View>
                    )}

                    <View style={styles.guessActionsRow}>
                      <Pressable
                        style={styles.submitGuessBtn}
                        onPress={() => submitGuess(guessQuery)}
                      >
                        <Text style={styles.submitGuessText}>Submit Guess</Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.skipBtn,
                          hasVotedSkip && styles.skipBtnVoted,
                        ]}
                        disabled={hasVotedSkip}
                        onPress={() => {
                          setHasVotedSkip(true);
                          socketRef.current?.emit("skipRound");
                        }}
                      >
                        <Text style={styles.skipBtnText}>
                          Skip ({skipVotes.votes}/{skipVotes.required})
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              )}

              {/* SUB-PHASE C: ROUND OVER OR MATCH OVER */}
              {(arenaSubPhase === "ROUND_OVER" || arenaSubPhase === "MATCH_OVER") &&
                roundResult && (
                  <View style={styles.resultPanel}>
                    <Ionicons
                      name={
                        arenaSubPhase === "MATCH_OVER"
                          ? roundResult.winner === myName
                            ? "trophy"
                            : "sad-outline"
                          : roundResult.reason === "win"
                            ? "football"
                            : "time-outline"
                      }
                      size={36}
                      color={
                        roundResult.winner === myName ? colors.secondary : colors.info
                      }
                    />
                    <Text style={styles.resultHeading}>
                      {arenaSubPhase === "MATCH_OVER"
                        ? roundResult.winner === myName
                          ? "VICTORY!"
                          : roundResult.winner === "Draw"
                            ? "MATCH DRAW"
                            : `${roundResult.winner} WINS!`
                        : roundResult.reason === "win"
                          ? `GOAL BY ${roundResult.winner}!`
                          : roundResult.reason === "skip"
                            ? "ROUND SKIPPED"
                            : "TIME'S UP!"}
                    </Text>

                    {roundResult.answer ? (
                      <Text style={styles.resultAnswer}>
                        Answer: {roundResult.answer}
                      </Text>
                    ) : null}

                    {roundResult.damageDealt ? (
                      <Text style={styles.damageBadge}>
                        -{roundResult.damageDealt} HP · {roundResult.playerTier}
                      </Text>
                    ) : null}

                    {/* Ranked MMR delta badge */}
                    {arenaSubPhase === "MATCH_OVER" && roundResult.matchStats && (
                      <View style={styles.mmrResultBox}>
                        {roundResult.winner === myName &&
                        roundResult.matchStats.winnerUpdates ? (
                          <Text style={[styles.mmrResultText, { color: colors.primary }]}>
                            {roundResult.matchStats.winnerUpdates.mmrChange} →{" "}
                            {roundResult.matchStats.winnerUpdates.newMMR} MMR (
                            {roundResult.matchStats.winnerUpdates.newLeague})
                          </Text>
                        ) : roundResult.matchStats.loserUpdates ? (
                          <Text style={[styles.mmrResultText, { color: colors.danger }]}>
                            {roundResult.matchStats.loserUpdates.mmrChange} →{" "}
                            {roundResult.matchStats.loserUpdates.newMMR} MMR (
                            {roundResult.matchStats.loserUpdates.newLeague})
                          </Text>
                        ) : null}
                      </View>
                    )}

                    {/* Expandable valid answers */}
                    {roundResult.allAnswers && roundResult.allAnswers.length > 0 && (
                      <View style={styles.answersDrawer}>
                        <Pressable
                          style={styles.answersToggle}
                          onPress={() => setShowAllAnswers((prev) => !prev)}
                        >
                          <Text style={styles.answersToggleText}>
                            {showAllAnswers ? "Hide" : "Show"} valid answers (
                            {roundResult.allAnswers.length})
                          </Text>
                          <Ionicons
                            name={showAllAnswers ? "chevron-up" : "chevron-down"}
                            size={15}
                            color={colors.info}
                          />
                        </Pressable>
                        {showAllAnswers && (
                          <View style={styles.answersList}>
                            {roundResult.allAnswers.slice(0, 14).map((a) => (
                              <View key={a.name} style={styles.answerChip}>
                                <Text style={styles.answerChipText}>{a.name}</Text>
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    )}

                    {arenaSubPhase === "ROUND_OVER" ? (
                      <Text style={styles.nextRoundHint}>
                        Next round team selection starts in 5 seconds...
                      </Text>
                    ) : (
                      <View style={styles.matchOverBtns}>
                        {!opponentLeft && (
                          <Pressable
                            style={[
                              styles.primaryBtn,
                              iVotedRematch && { opacity: 0.6 },
                            ]}
                            disabled={iVotedRematch}
                            onPress={() => socketRef.current?.emit("requestRematch")}
                          >
                            <Ionicons name="refresh" size={18} color={colors.bgDark} />
                            <Text style={styles.primaryBtnText}>
                              {iVotedRematch
                                ? `Waiting for opponent (${rematchVotes.length}/2)...`
                                : "Request Rematch"}
                            </Text>
                          </Pressable>
                        )}
                        <Pressable
                          style={styles.secondaryBtn}
                          onPress={handleLeaveArena}
                        >
                          <Text style={styles.secondaryBtnText}>Back to Lobby</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                )}

              {/* Compact Arena Feed */}
              {systemFeed.length > 0 && (
                <View style={styles.feedCard}>
                  <Text style={styles.feedHeader}>MATCH FEED</Text>
                  {systemFeed.slice(0, 3).map((m, i) => (
                    <Text key={i} style={styles.feedLine}>
                      {m.message}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgDark,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  sectionGap: {
    gap: spacing.md,
  },
  statusDotPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: radii.full,
  },
  statusDotText: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  errorCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: "rgba(244, 63, 94, 0.35)",
    padding: spacing.lg,
    alignItems: "center",
    gap: spacing.md,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },
  loaderBox: {
    paddingVertical: 64,
    alignItems: "center",
    gap: spacing.md,
  },
  loaderText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textMuted,
  },
  modeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  rankedCard: {
    borderColor: "rgba(251, 191, 36, 0.35)",
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  modeIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  modeBody: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  modeTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.text,
  },
  modeSub: {
    fontSize: 12,
    color: colors.textMuted,
  },
  mmrPill: {
    backgroundColor: colors.secondarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  mmrPillText: {
    fontSize: 10,
    fontWeight: "900",
    color: colors.secondary,
  },
  panelCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  panelTitle: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.3,
    color: colors.textMuted,
  },
  panelHeading: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
  },
  panelSub: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    marginTop: -6,
  },
  joinRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  codeInput: {
    flex: 1,
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  joinBtn: {
    backgroundColor: colors.info,
    borderRadius: radii.md,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  joinBtnText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
  accordionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  customForm: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.textMuted,
    marginTop: 4,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chip: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  chipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
  },
  chipTextActive: {
    color: colors.primary,
    fontWeight: "900",
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.lg,
    width: "100%",
    marginTop: 4,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
  secondaryBtn: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: "center",
    width: "100%",
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.textMuted,
  },
  dangerOutlineBtn: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "rgba(244, 63, 94, 0.4)",
    backgroundColor: colors.dangerSoft,
    paddingVertical: 12,
    paddingHorizontal: spacing.xl,
    width: "100%",
    alignItems: "center",
  },
  dangerOutlineText: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.danger,
  },
  centerCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
    color: colors.info,
  },
  giantCode: {
    fontSize: 36,
    fontWeight: "900",
    letterSpacing: 6,
    color: colors.secondary,
  },
  centerTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
    textAlign: "center",
  },
  elapsedClock: {
    fontSize: 28,
    fontWeight: "900",
    color: colors.primary,
    fontVariant: ["tabular-nums"],
  },
  centerHint: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
    textAlign: "center",
  },
  scoreboard: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  scoreCol: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    alignItems: "center",
    gap: 4,
  },
  scoreColSelf: {
    borderColor: colors.borderBright,
  },
  scorePlayerName: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.textMuted,
  },
  scoreBig: {
    fontSize: 24,
    fontWeight: "900",
  },
  hpTrack: {
    width: "100%",
    height: 6,
    borderRadius: radii.full,
    backgroundColor: colors.bgDark,
    overflow: "hidden",
  },
  hpFill: {
    height: "100%",
    backgroundColor: colors.primary,
  },
  opponentLeftBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "rgba(244, 63, 94, 0.35)",
    padding: spacing.md,
  },
  opponentLeftText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "800",
    color: colors.text,
  },
  leaveSmallBtn: {
    backgroundColor: colors.danger,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  leaveSmallText: {
    fontSize: 11,
    fontWeight: "900",
    color: colors.white,
  },
  lockRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  lockBadge: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  lockBadgeReady: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.borderBright,
  },
  lockBadgeWait: {
    backgroundColor: colors.bgDark,
    borderColor: colors.border,
  },
  lockBadgeText: {
    flex: 1,
    fontSize: 11,
    fontWeight: "700",
    color: colors.text,
  },
  waitingLockBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  waitingLockText: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.primary,
  },
  searchInput: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderBright,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  dropdown: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  dropdownTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
    flex: 1,
  },
  dropdownMeta: {
    fontSize: 11,
    color: colors.textDim,
    marginLeft: 8,
  },
  quickLabel: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
    color: colors.textDim,
  },
  quickWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  quickChip: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
  },
  wrongGuessText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.danger,
  },
  guessActionsRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  submitGuessBtn: {
    flex: 2,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    alignItems: "center",
  },
  submitGuessText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
  skipBtn: {
    flex: 1,
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: "center",
  },
  skipBtnVoted: {
    borderColor: colors.secondary,
    backgroundColor: colors.secondarySoft,
  },
  skipBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.textMuted,
  },
  resultPanel: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderBright,
    padding: spacing.lg,
    alignItems: "center",
    gap: spacing.sm,
  },
  resultHeading: {
    fontSize: 20,
    fontWeight: "900",
    color: colors.text,
    textAlign: "center",
  },
  resultAnswer: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.primary,
  },
  damageBadge: {
    fontSize: 12,
    fontWeight: "900",
    color: colors.secondary,
  },
  mmrResultBox: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  mmrResultText: {
    fontSize: 13,
    fontWeight: "900",
  },
  answersDrawer: {
    width: "100%",
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  answersToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  answersToggleText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.info,
  },
  answersList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
  },
  answerChip: {
    backgroundColor: colors.card,
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  answerChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.text,
  },
  nextRoundHint: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
    marginTop: 4,
  },
  matchOverBtns: {
    width: "100%",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  feedCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 4,
  },
  feedHeader: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
    color: colors.textDim,
  },
  feedLine: {
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 16,
  },
});
