import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { ApiClientError } from "../../src/api/client";
import {
  gameApi,
  type DailyAttempt,
  type DailyChallengeResponse,
  type DailyResultStatus,
  type DailyVerifyResponse,
  type PlayerOption,
  type XPResult,
} from "../../src/api/gameApi";
import {
  CommonPlayersDrawer,
  GameTopBar,
  OptionButton,
  TeamMatchupCard,
  TimerBar,
  XPToastBanner,
} from "../../src/components/GameUI";
import { useAuth } from "../../src/context/AuthContext";
import { guestGameCache } from "../../src/storage/guestGameCache";
import { colors, radii, spacing } from "../../src/theme/theme";
import { sounds } from "../../src/utils/sounds";

type TabMode = "CHALLENGE" | "ARCHIVE";
type GameStatus = "LOADING" | "READY" | "PLAYING" | "COMPLETED" | "ERROR";

const MAX_TIME = 30;
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DAY_HEADERS = ["S", "M", "T", "W", "T", "F", "S"];

function formatUtcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function getCountdownToUtcMidnight(): string {
  const now = new Date();
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)
  );
  const diff = Math.max(0, next.getTime() - now.getTime());
  const h = String(Math.floor(diff / 3600000)).padStart(2, "0");
  const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, "0");
  const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export default function DailyChallengeScreen() {
  const router = useRouter();
  const { user, isGuest, updateUserLocal } = useAuth();

  const [activeTab, setActiveTab] = useState<TabMode>("CHALLENGE");
  const [status, setStatus] = useState<GameStatus>("LOADING");
  const [challenge, setChallenge] = useState<DailyChallengeResponse | null>(null);
  const [serverToday, setServerToday] = useState<string>(formatUtcToday);

  const [timerSeconds, setTimerSeconds] = useState(MAX_TIME);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedOptionId, setSelectedOptionId] = useState<number | null>(null);
  const [revealMode, setRevealMode] = useState(false);
  const [attemptResult, setAttemptResult] = useState<DailyResultStatus | null>(null);
  const [secondsSpent, setSecondsSpent] = useState(0);
  const [revealedAnswerId, setRevealedAnswerId] = useState<number | null>(null);
  const [commonPlayers, setCommonPlayers] = useState<PlayerOption[]>([]);
  const [xpResult, setXpResult] = useState<XPResult | null>(null);

  const [attemptsMap, setAttemptsMap] = useState<Record<string, DailyAttempt>>(() =>
    isGuest ? guestGameCache.getDailyAttempts() : {}
  );
  const [archiveYear, setArchiveYear] = useState(() => new Date().getUTCFullYear());
  const [archiveMonth, setArchiveMonth] = useState(() => new Date().getUTCMonth());
  const [timeToNext, setTimeToNext] = useState(getCountdownToUtcMidnight);

  const isActiveRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const revealTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const verifyingRef = useRef(false);
  const challengeRef = useRef<DailyChallengeResponse | null>(null);

  challengeRef.current = challenge;

  const clearPlayTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (revealTimeoutRef.current) {
      clearTimeout(revealTimeoutRef.current);
      revealTimeoutRef.current = null;
    }
  }, []);

  const loadHistory = useCallback(async () => {
    if (isGuest || !user) {
      setAttemptsMap(guestGameCache.getDailyAttempts());
      return;
    }
    try {
      const data = await gameApi.getDailyHistory();
      if (isActiveRef.current) {
        setAttemptsMap(data.attempts || {});
      }
    } catch {
      // Non-fatal: calendar still renders without ticks until retried
    }
  }, [isGuest, user]);

  const loadChallenge = useCallback(
    async (targetDate?: string | null) => {
      clearPlayTimers();
      verifyingRef.current = false;
      setStatus("LOADING");
      setXpResult(null);
      setSelectedOptionId(null);
      setSubmitting(false);
      setRevealMode(false);
      setAttemptResult(null);
      setRevealedAnswerId(null);
      setCommonPlayers([]);
      setTimerSeconds(MAX_TIME);

      try {
        const data = await gameApi.getDailyChallenge(targetDate);
        if (!isActiveRef.current) return;

        if (!targetDate) {
          setServerToday(data.date);
          const [y, m] = data.date.split("-").map(Number);
          if (y && m) {
            setArchiveYear(y);
            setArchiveMonth(m - 1);
          }
        }
        setChallenge(data);

        if (data.alreadyAttempted && data.attempt) {
          setAttemptResult(data.attempt.result);
          setSecondsSpent(data.attempt.secondsSpent || 0);
          setSelectedOptionId(data.attempt.selectedOptionId);
          setRevealedAnswerId(data.correctAnswer?.id ?? null);
          setCommonPlayers(data.commonPlayersDetails || []);
          setRevealMode(true);
          setStatus("COMPLETED");
          return;
        }

        if (isGuest) {
          const guestAttempt = guestGameCache.getDailyAttempts()[data.date];
          if (guestAttempt) {
            setAttemptResult(guestAttempt.result);
            setSecondsSpent(guestAttempt.secondsSpent);
            setSelectedOptionId(guestAttempt.selectedOptionId);
            setRevealedAnswerId(guestAttempt.correctAnswer?.id ?? null);
            setCommonPlayers(guestAttempt.commonPlayersDetails || []);
            setRevealMode(true);
            setStatus("COMPLETED");
            return;
          }
        }

        setStatus("READY");
      } catch (err) {
        if (!isActiveRef.current) return;
        setStatus("ERROR");
        Alert.alert(
          "Could not load Daily Challenge",
          err instanceof Error ? err.message : "Please try again."
        );
      }
    },
    [clearPlayTimers, isGuest]
  );

  useEffect(() => {
    isActiveRef.current = true;
    loadChallenge();
    loadHistory();

    const clock = setInterval(() => {
      setTimeToNext(getCountdownToUtcMidnight());
    }, 1000);

    return () => {
      isActiveRef.current = false;
      clearPlayTimers();
      clearInterval(clock);
    };
  }, [clearPlayTimers, loadChallenge, loadHistory]);

  const handleStartChallenge = async () => {
    const qId = challenge?.questionId;
    if (!qId || starting) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setStarting(true);
    try {
      await gameApi.startDailyChallenge(qId);
      if (!isActiveRef.current) return;
      setTimerSeconds(MAX_TIME);
      setSelectedOptionId(null);
      setRevealMode(false);
      setAttemptResult(null);
      setStatus("PLAYING");
    } catch (err) {
      if (!isActiveRef.current) return;
      if (err instanceof ApiClientError && err.status === 404) {
        loadChallenge(challenge?.date);
        return;
      }
      Alert.alert(
        "Could not start",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      if (isActiveRef.current) setStarting(false);
    }
  };

  const submitAnswer = useCallback(
    async (optionId: number | null) => {
      const current = challengeRef.current;
      if (!current?.questionId || verifyingRef.current || !isActiveRef.current) return;

      verifyingRef.current = true;
      clearPlayTimers();
      setSelectedOptionId(optionId);
      setSubmitting(true);

      try {
        const data = await gameApi.verifyAnswer<DailyVerifyResponse>(
          current.questionId,
          optionId
        );
        if (!isActiveRef.current) return;

        setAttemptResult(data.result);
        setSecondsSpent(data.secondsSpent);
        setRevealedAnswerId(data.correctAnswer.id);
        setCommonPlayers(data.commonPlayersDetails || []);
        setSubmitting(false);
        setRevealMode(true);
        setChallenge((prev) =>
          prev
            ? {
                ...prev,
                correctAnswer: data.correctAnswer,
                commonPlayersDetails: data.commonPlayersDetails || [],
              }
            : prev
        );

        const record: DailyAttempt = {
          result: data.result,
          selectedOptionId: optionId,
          secondsSpent: data.secondsSpent,
        };
        setAttemptsMap((prev) => ({ ...prev, [current.date]: record }));
        if (isGuest) {
          guestGameCache.setDailyAttempt(current.date, {
            ...record,
            correctAnswer: data.correctAnswer,
            commonPlayersDetails: data.commonPlayersDetails || [],
          });
        }

        if (data.result === "CORRECT") {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          if (data.xpResult?.leveledUp) sounds.levelUp();
          else sounds.correct();
          if (data.xpResult) {
            setXpResult(data.xpResult);
            updateUserLocal({
              xp: data.xpResult.newXP,
              level: data.xpResult.newLevel,
            });
          }
        } else {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          if (data.result === "TIMEOUT") sounds.timeout();
          else sounds.wrong();
        }

        revealTimeoutRef.current = setTimeout(() => {
          if (isActiveRef.current) {
            setStatus("COMPLETED");
          }
        }, 1600);
      } catch (err) {
        if (!isActiveRef.current) return;
        if (err instanceof ApiClientError && err.status === 404) {
          // Server restarted or session expired — reload without burning attempt
          loadChallenge(current.date);
          return;
        }
        verifyingRef.current = false;
        setSubmitting(false);
        setSelectedOptionId(null);
        setRevealMode(false);
        Alert.alert(
          "Verification Error",
          err instanceof Error ? err.message : "Could not verify answer."
        );
      }
    },
    [clearPlayTimers, isGuest, loadChallenge, updateUserLocal]
  );

  // Active 30s countdown
  useEffect(() => {
    if (status !== "PLAYING" || revealMode || submitting) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          submitAnswer(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [status, revealMode, submitting, submitAnswer]);

  const isViewingToday = challenge?.date === serverToday;

  const handleShare = async () => {
    if (!challenge || !attemptResult) return;
    const emoji =
      attemptResult === "CORRECT" ? "🟩" : attemptResult === "TIMEOUT" ? "⏱️" : "🟥";
    const statusText =
      attemptResult === "CORRECT"
        ? `Solved in ${secondsSpent}s!`
        : attemptResult === "TIMEOUT"
          ? "Timed out!"
          : "Missed today's connection!";
    const message = `⚽ CrossTeam Clash Daily (${challenge.date})\n${emoji} ${statusText}\n${challenge.team1.name} × ${challenge.team2.name}\nhttps://crossteam-clash.onrender.com/daily`;
    try {
      await Share.share({ message });
    } catch {
      // User dismissed share sheet
    }
  };

  // Calendar grid generation for archiveMonth / archiveYear
  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(Date.UTC(archiveYear, archiveMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(archiveYear, archiveMonth + 1, 0)).getUTCDate();
    const cells: (null | { day: number; dateStr: string; isFuture: boolean; isToday: boolean })[] = [];

    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${archiveYear}-${pad2(archiveMonth + 1)}-${pad2(day)}`;
      cells.push({
        day,
        dateStr,
        isFuture: dateStr > serverToday,
        isToday: dateStr === serverToday,
      });
    }
    return cells;
  }, [archiveYear, archiveMonth, serverToday]);

  const solvedCount = useMemo(
    () => Object.values(attemptsMap).filter((a) => a.result === "CORRECT").length,
    [attemptsMap]
  );

  const [todayY, todayM] = serverToday.split("-").map(Number);
  const canGoNextMonth =
    archiveYear < todayY || (archiveYear === todayY && archiveMonth < todayM - 1);

  const shiftMonth = (delta: number) => {
    let m = archiveMonth + delta;
    let y = archiveYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setArchiveYear(y);
    setArchiveMonth(m);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <GameTopBar
          title="DAILY CHALLENGE"
          subtitle={challenge ? challenge.date : serverToday}
          onBack={() => router.back()}
          right={
            <View style={styles.solvedPill}>
              <Ionicons name="checkmark-done" size={14} color={colors.primary} />
              <Text style={styles.solvedPillText}>{solvedCount}</Text>
            </View>
          }
        />

        {/* Segmented Tab Switcher */}
        <View style={styles.tabBar}>
          <Pressable
            style={[styles.tabBtn, activeTab === "CHALLENGE" && styles.tabBtnActive]}
            onPress={() => setActiveTab("CHALLENGE")}
          >
            <Ionicons
              name="football-outline"
              size={15}
              color={activeTab === "CHALLENGE" ? colors.bgDark : colors.textMuted}
            />
            <Text
              style={[
                styles.tabText,
                activeTab === "CHALLENGE" && styles.tabTextActive,
              ]}
            >
              {isViewingToday ? "Today" : challenge?.date || "Challenge"}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, activeTab === "ARCHIVE" && styles.tabBtnActive]}
            onPress={() => {
              setActiveTab("ARCHIVE");
              loadHistory();
            }}
          >
            <Ionicons
              name="calendar-outline"
              size={15}
              color={activeTab === "ARCHIVE" ? colors.bgDark : colors.textMuted}
            />
            <Text
              style={[
                styles.tabText,
                activeTab === "ARCHIVE" && styles.tabTextActive,
              ]}
            >
              Archive Calendar
            </Text>
          </Pressable>
        </View>

        {/* ─── CHALLENGE TAB ─── */}
        {activeTab === "CHALLENGE" && (
          <View style={styles.sectionGap}>
            {status === "LOADING" && (
              <View style={styles.loaderBox}>
                <ActivityIndicator size="large" color={colors.secondary} />
                <Text style={styles.loaderText}>Loading daily matchup...</Text>
              </View>
            )}

            {status === "ERROR" && (
              <View style={styles.card}>
                <Text style={styles.errorTitle}>Could not load challenge</Text>
                <Pressable style={styles.primaryBtn} onPress={() => loadChallenge(challenge?.date)}>
                  <Text style={styles.primaryBtnText}>Retry</Text>
                </Pressable>
              </View>
            )}

            {status === "READY" && challenge && (
              <View style={styles.card}>
                <View style={styles.dateBadgeRow}>
                  <View
                    style={[
                      styles.dateBadge,
                      !isViewingToday && { backgroundColor: colors.infoSoft },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dateBadgeText,
                        !isViewingToday && { color: colors.info },
                      ]}
                    >
                      {isViewingToday ? "TODAY'S LIVE PUZZLE" : `ARCHIVE · ${challenge.date}`}
                    </Text>
                  </View>
                  {!isViewingToday && (
                    <Pressable onPress={() => loadChallenge(null)}>
                      <Text style={styles.jumpTodayText}>Jump to Today</Text>
                    </Pressable>
                  )}
                </View>

                <Text style={styles.readyTitle}>One Shot. 30 Seconds.</Text>
                <Text style={styles.readyDesc}>
                  Everyone around the world gets the exact same two clubs for {challenge.date}.
                  Tap Start when you are ready — the 30-second server clock begins immediately.
                </Text>

                {!isViewingToday && (
                  <View style={styles.archiveNotice}>
                    <Ionicons name="calendar" size={14} color={colors.info} />
                    <Text style={styles.archiveNoticeText}>
                      Archive puzzles count toward your calendar completion (XP is awarded on
                      today's live challenge).
                    </Text>
                  </View>
                )}

                <Pressable
                  style={styles.startBtn}
                  onPress={handleStartChallenge}
                  disabled={starting}
                >
                  {starting ? (
                    <ActivityIndicator size="small" color={colors.bgDark} />
                  ) : (
                    <>
                      <Ionicons name="play" size={18} color={colors.bgDark} />
                      <Text style={styles.startBtnText}>Start Daily Challenge</Text>
                    </>
                  )}
                </Pressable>
              </View>
            )}

            {status === "PLAYING" && challenge && (
              <View style={styles.sectionGap}>
                <TimerBar seconds={timerSeconds} maxSeconds={MAX_TIME} />
                <TeamMatchupCard team1={challenge.team1} team2={challenge.team2} />
                <View style={styles.optionsList}>
                  {challenge.options.map((opt, idx) => (
                    <OptionButton
                      key={opt.id}
                      index={idx}
                      title={opt.name}
                      subtitle={
                        revealMode
                          ? [opt.position, opt.country].filter(Boolean).join(" · ")
                          : null
                      }
                      revealMode={revealMode}
                      isSelected={selectedOptionId === opt.id}
                      isCorrectAnswer={revealedAnswerId === opt.id}
                      verifying={submitting}
                      disabled={submitting}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        submitAnswer(opt.id);
                      }}
                    />
                  ))}
                </View>
              </View>
            )}

            {status === "COMPLETED" && challenge && (
              <View style={styles.sectionGap}>
                <View
                  style={[
                    styles.resultCard,
                    attemptResult === "CORRECT"
                      ? styles.resultCardWin
                      : styles.resultCardLoss,
                  ]}
                >
                  <Ionicons
                    name={
                      attemptResult === "CORRECT"
                        ? "checkmark-circle"
                        : attemptResult === "TIMEOUT"
                          ? "time"
                          : "close-circle"
                    }
                    size={36}
                    color={attemptResult === "CORRECT" ? colors.primary : colors.danger}
                  />
                  <Text style={styles.resultTitle}>
                    {attemptResult === "CORRECT"
                      ? "CHALLENGE SOLVED!"
                      : attemptResult === "TIMEOUT"
                        ? "TIME'S UP!"
                        : "BETTER LUCK NEXT TIME"}
                  </Text>
                  <Text style={styles.resultMeta}>
                    {challenge.date} · {secondsSpent}s spent
                  </Text>
                </View>

                <XPToastBanner xpResult={xpResult} />

                <TeamMatchupCard team1={challenge.team1} team2={challenge.team2} />

                <View style={styles.optionsList}>
                  {challenge.options.map((opt, idx) => (
                    <OptionButton
                      key={opt.id}
                      index={idx}
                      title={opt.name}
                      subtitle={[opt.position, opt.country].filter(Boolean).join(" · ")}
                      revealMode
                      isSelected={selectedOptionId === opt.id}
                      isCorrectAnswer={
                        (revealedAnswerId ?? challenge.correctAnswer?.id) === opt.id
                      }
                      onPress={() => {}}
                    />
                  ))}
                </View>

                <CommonPlayersDrawer
                  players={commonPlayers}
                  correctAnswerId={revealedAnswerId ?? challenge.correctAnswer?.id}
                />

                <View style={styles.actionRow}>
                  <Pressable style={styles.shareBtn} onPress={handleShare}>
                    <Ionicons name="share-outline" size={18} color={colors.bgDark} />
                    <Text style={styles.shareBtnText}>Share Result</Text>
                  </Pressable>
                  <Pressable
                    style={styles.archiveShortcutBtn}
                    onPress={() => {
                      setActiveTab("ARCHIVE");
                      loadHistory();
                    }}
                  >
                    <Ionicons name="calendar-outline" size={16} color={colors.text} />
                    <Text style={styles.archiveShortcutText}>Archive</Text>
                  </Pressable>
                </View>

                <View style={styles.countdownCard}>
                  <Text style={styles.countdownLabel}>NEXT DAILY PUZZLE (UTC)</Text>
                  <Text style={styles.countdownVal}>{timeToNext}</Text>
                </View>
              </View>
            )}
          </View>
        )}

        {/* ─── ARCHIVE CALENDAR TAB ─── */}
        {activeTab === "ARCHIVE" && (
          <View style={styles.sectionGap}>
            <View style={styles.calendarCard}>
              <View style={styles.calHeader}>
                <Pressable
                  style={styles.calNavBtn}
                  onPress={() => shiftMonth(-1)}
                  hitSlop={8}
                >
                  <Ionicons name="chevron-back" size={18} color={colors.text} />
                </Pressable>
                <Text style={styles.calMonthTitle}>
                  {MONTH_NAMES[archiveMonth]} {archiveYear}
                </Text>
                <Pressable
                  style={[styles.calNavBtn, !canGoNextMonth && { opacity: 0.3 }]}
                  onPress={() => canGoNextMonth && shiftMonth(1)}
                  disabled={!canGoNextMonth}
                  hitSlop={8}
                >
                  <Ionicons name="chevron-forward" size={18} color={colors.text} />
                </Pressable>
              </View>

              <View style={styles.weekRow}>
                {DAY_HEADERS.map((d, i) => (
                  <Text key={`${d}-${i}`} style={styles.weekDayLabel}>
                    {d}
                  </Text>
                ))}
              </View>

              <View style={styles.daysGrid}>
                {calendarCells.map((cell, idx) => {
                  if (!cell) {
                    return <View key={`empty-${idx}`} style={styles.dayCellWrap} />;
                  }
                  const attempt = attemptsMap[cell.dateStr];
                  const isSolved = attempt?.result === "CORRECT";
                  const isMissed =
                    attempt?.result === "INCORRECT" || attempt?.result === "TIMEOUT";

                  return (
                    <View key={cell.dateStr} style={styles.dayCellWrap}>
                      <Pressable
                        disabled={cell.isFuture}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setActiveTab("CHALLENGE");
                          loadChallenge(cell.dateStr);
                        }}
                        style={({ pressed }) => [
                          styles.dayCell,
                          cell.isFuture && styles.dayCellFuture,
                          cell.isToday && styles.dayCellToday,
                          isSolved && styles.dayCellSolved,
                          isMissed && styles.dayCellMissed,
                          pressed && !cell.isFuture && { opacity: 0.75 },
                        ]}
                      >
                        {cell.isFuture ? (
                          <View style={styles.futureDot} />
                        ) : (
                          <>
                            <Text
                              style={[
                                styles.dayNum,
                                isSolved && { color: colors.primary },
                                isMissed && { color: colors.danger },
                              ]}
                            >
                              {cell.day}
                            </Text>
                            {isSolved ? (
                              <Ionicons
                                name="checkmark"
                                size={11}
                                color={colors.primary}
                              />
                            ) : isMissed ? (
                              <Ionicons name="close" size={11} color={colors.danger} />
                            ) : null}
                          </>
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </View>

              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                  <Text style={styles.legendText}>Solved</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.danger }]} />
                  <Text style={styles.legendText}>Missed</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.secondary }]} />
                  <Text style={styles.legendText}>Today</Text>
                </View>
              </View>
            </View>

            <View style={styles.syncNote}>
              <Ionicons
                name={isGuest ? "cloud-offline-outline" : "cloud-done-outline"}
                size={16}
                color={isGuest ? colors.textMuted : colors.primary}
              />
              <Text style={styles.syncNoteText}>
                {isGuest
                  ? "Guest mode tracks ticks for this session only. Sign in to sync your archive across Web and Mobile."
                  : "Synced with your account — solved ticks stay identical on Web and Mobile."}
              </Text>
            </View>
          </View>
        )}
      </ScrollView>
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
  solvedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderBright,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  solvedPillText: {
    fontSize: 12,
    fontWeight: "900",
    color: colors.primary,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: radii.sm,
  },
  tabBtnActive: {
    backgroundColor: colors.secondary,
  },
  tabText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.bgDark,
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
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
    textAlign: "center",
  },
  dateBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dateBadge: {
    backgroundColor: colors.secondarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  dateBadgeText: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    color: colors.secondary,
  },
  jumpTodayText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.primary,
  },
  readyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.text,
  },
  readyDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  archiveNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: colors.infoSoft,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  archiveNoticeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
  },
  startBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.secondary,
    borderRadius: radii.md,
    paddingVertical: 14,
  },
  startBtnText: {
    fontSize: 15,
    fontWeight: "900",
    color: colors.bgDark,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
  optionsList: {
    gap: spacing.sm,
  },
  resultCard: {
    borderRadius: radii.xl,
    borderWidth: 1.5,
    padding: spacing.lg,
    alignItems: "center",
    gap: 4,
  },
  resultCardWin: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.borderBright,
  },
  resultCardLoss: {
    backgroundColor: colors.dangerSoft,
    borderColor: "rgba(244, 63, 94, 0.35)",
  },
  resultTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
    marginTop: 4,
  },
  resultMeta: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
  },
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  shareBtn: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
  },
  shareBtnText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
  archiveShortcutBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 13,
  },
  archiveShortcutText: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.text,
  },
  countdownCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: "center",
    gap: 2,
  },
  countdownLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
    color: colors.textDim,
  },
  countdownVal: {
    fontSize: 20,
    fontWeight: "900",
    color: colors.secondary,
    fontVariant: ["tabular-nums"],
  },
  calendarCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  calHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  calNavBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  calMonthTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.text,
  },
  weekRow: {
    flexDirection: "row",
  },
  weekDayLabel: {
    width: "14.285%",
    textAlign: "center",
    fontSize: 11,
    fontWeight: "800",
    color: colors.textDim,
  },
  daysGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  dayCellWrap: {
    width: "14.285%",
    padding: 3,
  },
  dayCell: {
    aspectRatio: 1,
    borderRadius: radii.sm,
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  dayCellFuture: {
    backgroundColor: "transparent",
    borderColor: "transparent",
  },
  dayCellToday: {
    borderColor: colors.secondary,
    borderWidth: 1.5,
  },
  dayCellSolved: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.borderBright,
  },
  dayCellMissed: {
    backgroundColor: colors.dangerSoft,
    borderColor: "rgba(244, 63, 94, 0.35)",
  },
  futureDot: {
    width: 5,
    height: 5,
    borderRadius: radii.full,
    backgroundColor: colors.border,
  },
  dayNum: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.text,
  },
  legendRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.lg,
    paddingTop: spacing.xs,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  legendText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
  },
  syncNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  syncNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
});
