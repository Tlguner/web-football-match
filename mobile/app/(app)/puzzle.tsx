import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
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
  type CareerPuzzleQuestionResponse,
  type CareerPuzzleVerifyResponse,
  type XPResult,
} from "../../src/api/gameApi";
import {
  GameTopBar,
  OptionButton,
  TimerBar,
  XPToastBanner,
} from "../../src/components/GameUI";
import { useAuth } from "../../src/context/AuthContext";
import { guestGameCache } from "../../src/storage/guestGameCache";
import { colors, radii, spacing } from "../../src/theme/theme";
import { sounds } from "../../src/utils/sounds";

type PuzzleStatus = "LOADING" | "PLAYING" | "ERROR";
type RoundFeedback = "CORRECT" | "INCORRECT" | "TIMEOUT" | null;

const MAX_TIME = 30;

export default function CareerPuzzleScreen() {
  const router = useRouter();
  const { user, isGuest, updateUserLocal } = useAuth();

  const [status, setStatus] = useState<PuzzleStatus>("LOADING");
  const [question, setQuestion] = useState<CareerPuzzleQuestionResponse | null>(null);
  const [timerSeconds, setTimerSeconds] = useState(MAX_TIME);
  const [selectedOptionId, setSelectedOptionId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [revealMode, setRevealMode] = useState(false);
  const [revealedClubName, setRevealedClubName] = useState<string | null>(null);
  const [revealedClubId, setRevealedClubId] = useState<number | null>(null);
  const [roundFeedback, setRoundFeedback] = useState<RoundFeedback>(null);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(() =>
    !isGuest && user ? user.puzzle_best_streak || 0 : guestGameCache.getPuzzleBest()
  );
  const [newRecord, setNewRecord] = useState(false);
  const [xpResult, setXpResult] = useState<XPResult | null>(null);

  const isActiveRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoNextRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const verifyingRef = useRef(false);
  const questionRef = useRef<CareerPuzzleQuestionResponse | null>(null);

  questionRef.current = question;

  useEffect(() => {
    if (!isGuest && user) {
      setBestStreak(user.puzzle_best_streak || 0);
    }
  }, [user, isGuest]);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoNextRef.current) {
      clearTimeout(autoNextRef.current);
      autoNextRef.current = null;
    }
  }, []);

  const fetchNextPuzzle = useCallback(
    async (opts?: { newSession?: boolean }) => {
      if (!isActiveRef.current) return;
      clearTimers();
      verifyingRef.current = false;

      setStatus("LOADING");
      setSelectedOptionId(null);
      setSubmitting(false);
      setRevealMode(false);
      setRevealedClubName(null);
      setRevealedClubId(null);
      setRoundFeedback(null);
      setNewRecord(false);
      setXpResult(null);
      setTimerSeconds(MAX_TIME);

      try {
        const data = await gameApi.getCareerPuzzleQuestion({
          sessionId: opts?.newSession ? null : sessionIdRef.current,
          newSession: opts?.newSession,
        });
        if (!isActiveRef.current) return;

        sessionIdRef.current = data.sessionId;
        setStreak(data.streak);
        setQuestion(data);
        setStatus("PLAYING");
      } catch (err) {
        if (!isActiveRef.current) return;
        setStatus("ERROR");
        Alert.alert(
          "Could not load Career Puzzle",
          err instanceof Error ? err.message : "Please try again."
        );
      }
    },
    [clearTimers]
  );

  useEffect(() => {
    isActiveRef.current = true;
    fetchNextPuzzle({ newSession: true });

    return () => {
      isActiveRef.current = false;
      clearTimers();
    };
  }, [clearTimers, fetchNextPuzzle]);

  const submitAnswer = useCallback(
    async (optionId: number | null) => {
      const currentQ = questionRef.current;
      if (!currentQ || verifyingRef.current || !isActiveRef.current) return;

      verifyingRef.current = true;
      clearTimers();
      setSelectedOptionId(optionId);
      setSubmitting(true);

      try {
        const data = await gameApi.verifyAnswer<CareerPuzzleVerifyResponse>(
          currentQ.questionId,
          optionId
        );
        if (!isActiveRef.current) return;

        setRevealedClubId(data.correctAnswer.id);
        setRevealedClubName(data.correctAnswer.name);
        setStreak(data.streak);
        setRoundFeedback(
          data.timedOut ? "TIMEOUT" : data.isCorrect ? "CORRECT" : "INCORRECT"
        );
        setSubmitting(false);
        setRevealMode(true);

        if (data.isCorrect) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          if (data.xpResult?.leveledUp) {
            sounds.levelUp();
          } else if (data.streak > 0 && data.streak % 5 === 0) {
            sounds.streak();
          } else {
            sounds.correct();
          }
          if (data.xpResult) {
            setXpResult(data.xpResult);
          }

          if (!isGuest && user) {
            if (typeof data.bestStreak === "number") {
              setBestStreak(data.bestStreak);
            }
            if (data.newRecord) setNewRecord(true);
            const patch: Partial<typeof user> = {};
            if (data.xpResult) {
              patch.xp = data.xpResult.newXP;
              patch.level = data.xpResult.newLevel;
            }
            if (data.newRecord && typeof data.bestStreak === "number") {
              patch.puzzle_best_streak = data.bestStreak;
            }
            if (Object.keys(patch).length > 0) updateUserLocal(patch);
          } else if (guestGameCache.setPuzzleBest(data.streak)) {
            setBestStreak(data.streak);
            setNewRecord(true);
          }

          autoNextRef.current = setTimeout(() => {
            if (isActiveRef.current) {
              fetchNextPuzzle();
            }
          }, 2800);
        } else {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          if (data.timedOut) sounds.timeout();
          else sounds.wrong();
        }
      } catch (err) {
        if (!isActiveRef.current) return;
        if (err instanceof ApiClientError && err.status === 404) {
          sessionIdRef.current = null;
          setStreak(0);
          Alert.alert(
            "Session Expired",
            "Your puzzle session expired. Starting a fresh streak."
          );
          fetchNextPuzzle({ newSession: true });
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
    [clearTimers, fetchNextPuzzle, isGuest, updateUserLocal, user]
  );

  // 30s Timer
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

  const showHelp = () => {
    Alert.alert(
      "How to Play Career Puzzle",
      "You see a famous footballer's chronological club transfer history with one club hidden as '?'.\n\nPick the missing club within 30 seconds to extend your streak and earn +10 XP per correct answer!"
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <GameTopBar
          title="CAREER PUZZLE"
          subtitle="GUESS THE MISSING CLUB"
          onBack={() => router.back()}
          right={
            <View style={styles.headerRight}>
              <View style={styles.streakPill}>
                <Ionicons name="flame" size={14} color={colors.purple} />
                <Text style={styles.streakText}>{streak}</Text>
              </View>
              <Pressable style={styles.helpBtn} onPress={showHelp} hitSlop={8}>
                <Ionicons name="help" size={16} color={colors.textMuted} />
              </Pressable>
            </View>
          }
        />

        {/* Best streak bar */}
        <View style={styles.statsBar}>
          <Text style={styles.statsText}>STREAK: {streak}</Text>
          <Text style={styles.statsText}>BEST: {Math.max(bestStreak, streak)}</Text>
        </View>

        {status === "LOADING" && (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={colors.purple} />
            <Text style={styles.loaderText}>Building transfer timeline...</Text>
          </View>
        )}

        {status === "ERROR" && (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Could not load career puzzle</Text>
            <Pressable style={styles.nextBtn} onPress={() => fetchNextPuzzle()}>
              <Text style={styles.nextBtnText}>Try Again</Text>
            </Pressable>
          </View>
        )}

        {status === "PLAYING" && question && (
          <View style={styles.sectionGap}>
            <TimerBar seconds={timerSeconds} maxSeconds={MAX_TIME} />

            {/* Player Bio + Transfer Timeline Card */}
            <View style={styles.timelineCard}>
              <View style={styles.playerHeader}>
                <View style={styles.playerIconWrap}>
                  <Ionicons name="person" size={20} color={colors.purple} />
                </View>
                <View style={styles.playerTextWrap}>
                  <Text style={styles.playerName}>{question.playerName}</Text>
                  <Text style={styles.playerMeta}>
                    {[question.playerPosition, question.playerCountry]
                      .filter(Boolean)
                      .join(" · ") || "Footballer Career Path"}
                  </Text>
                </View>
              </View>

              <Text style={styles.timelineLabel}>TRANSFER TIMELINE</Text>
              <View style={styles.pathWrap}>
                {question.path.map((step, idx) => {
                  const isHidden = step.name === "?";
                  const showRevealed = isHidden && revealMode && revealedClubName;
                  return (
                    <React.Fragment key={`${step.name}-${idx}`}>
                      <View
                        style={[
                          styles.clubChip,
                          isHidden && !showRevealed && styles.clubChipMystery,
                          showRevealed &&
                            (roundFeedback === "CORRECT"
                              ? styles.clubChipSolved
                              : styles.clubChipRevealedWrong),
                        ]}
                      >
                        <Text
                          style={[
                            styles.clubChipName,
                            isHidden && !showRevealed && styles.clubChipMysteryText,
                          ]}
                        >
                          {showRevealed
                            ? revealedClubName
                            : isHidden
                              ? "?  MISSING CLUB"
                              : step.name}
                        </Text>
                        {!isHidden && step.league ? (
                          <Text style={styles.clubChipLeague}>{step.league}</Text>
                        ) : null}
                      </View>
                      {idx < question.path.length - 1 && (
                        <Ionicons
                          name="arrow-forward"
                          size={14}
                          color={colors.textDim}
                          style={styles.pathArrow}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </View>
            </View>

            {/* 4 Club Options */}
            <View style={styles.optionsList}>
              {question.options.map((opt, idx) => (
                <OptionButton
                  key={opt.id}
                  index={idx}
                  title={opt.name}
                  subtitle={opt.league}
                  revealMode={revealMode}
                  isSelected={selectedOptionId === opt.id}
                  isCorrectAnswer={revealedClubId === opt.id}
                  verifying={submitting}
                  disabled={submitting}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    submitAnswer(opt.id);
                  }}
                />
              ))}
            </View>

            {/* Reveal Feedback */}
            {revealMode && (
              <View style={styles.feedbackWrap}>
                <View
                  style={[
                    styles.feedbackBanner,
                    roundFeedback === "CORRECT"
                      ? styles.feedbackCorrect
                      : styles.feedbackWrong,
                  ]}
                >
                  <Ionicons
                    name={
                      roundFeedback === "CORRECT"
                        ? "checkmark-circle"
                        : roundFeedback === "TIMEOUT"
                          ? "time"
                          : "close-circle"
                    }
                    size={20}
                    color={roundFeedback === "CORRECT" ? colors.primary : colors.danger}
                  />
                  <Text style={styles.feedbackText}>
                    {roundFeedback === "CORRECT"
                      ? newRecord
                        ? `Correct! New Best Streak (${streak})!`
                        : `Correct! Streak: ${streak}`
                      : roundFeedback === "TIMEOUT"
                        ? `Time's up! Missing club: ${revealedClubName || ""}`
                        : `Missed! Missing club: ${revealedClubName || ""}`}
                  </Text>
                </View>

                <XPToastBanner xpResult={xpResult} />

                <Pressable style={styles.nextBtn} onPress={() => fetchNextPuzzle()}>
                  <Text style={styles.nextBtnText}>
                    {roundFeedback === "CORRECT" ? "Next Puzzle" : "Try Next Puzzle"}
                  </Text>
                  <Ionicons name="arrow-forward" size={16} color={colors.bgDark} />
                </Pressable>
              </View>
            )}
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
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  streakPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.purpleSoft,
    borderWidth: 1,
    borderColor: "rgba(167, 139, 250, 0.35)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  streakText: {
    fontSize: 13,
    fontWeight: "900",
    color: colors.purple,
  },
  helpBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  statsBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  statsText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.textMuted,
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
  errorCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    alignItems: "center",
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
  },
  timelineCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  playerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  playerIconWrap: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    backgroundColor: colors.purpleSoft,
    borderWidth: 1,
    borderColor: "rgba(167, 139, 250, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  playerTextWrap: {
    flex: 1,
  },
  playerName: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
  },
  playerMeta: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
    marginTop: 1,
  },
  timelineLabel: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    color: colors.textDim,
  },
  pathWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  clubChip: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  clubChipMystery: {
    backgroundColor: colors.purpleSoft,
    borderColor: colors.purple,
    borderWidth: 1.5,
  },
  clubChipSolved: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  clubChipRevealedWrong: {
    backgroundColor: colors.secondarySoft,
    borderColor: colors.secondary,
    borderWidth: 1.5,
  },
  clubChipName: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.text,
  },
  clubChipMysteryText: {
    color: colors.purple,
    fontWeight: "900",
  },
  clubChipLeague: {
    fontSize: 9,
    fontWeight: "600",
    color: colors.textDim,
    marginTop: 1,
  },
  pathArrow: {
    marginHorizontal: 1,
  },
  optionsList: {
    gap: spacing.sm,
  },
  feedbackWrap: {
    gap: spacing.sm,
  },
  feedbackBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  feedbackCorrect: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.borderBright,
  },
  feedbackWrong: {
    backgroundColor: colors.dangerSoft,
    borderColor: "rgba(244, 63, 94, 0.35)",
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
    color: colors.text,
  },
  nextBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
  },
  nextBtnText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
});
