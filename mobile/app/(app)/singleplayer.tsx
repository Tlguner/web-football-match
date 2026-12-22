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
  type Difficulty,
  type PlayerOption,
  type SingleplayerQuestionResponse,
  type SingleplayerVerifyResponse,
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
import { maybeShowInterstitial } from "../../src/services/ads";
import { sounds } from "../../src/utils/sounds";

type ScreenPhase = "MODE_SELECT" | "PLAYING" | "GAME_OVER";
type RoundFeedback = "CORRECT" | "INCORRECT" | "TIMEOUT" | null;

const MAX_TIME = 15;

const DIFFICULTIES: {
  id: Difficulty;
  title: string;
  subtitle: string;
  xpLabel: string;
  color: string;
  bg: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: "easy",
    title: "Easy",
    subtitle: "20 iconic elite clubs & famous stars",
    xpLabel: "10+ XP",
    color: colors.primary,
    bg: colors.primarySoft,
    icon: "shield-checkmark",
  },
  {
    id: "normal",
    title: "Normal",
    subtitle: "Top 10 global leagues & mixed eras",
    xpLabel: "15+ XP",
    color: colors.secondary,
    bg: colors.secondarySoft,
    icon: "flame",
  },
  {
    id: "hard",
    title: "Hard",
    subtitle: "Full 578k+ player-club database",
    xpLabel: "20+ XP",
    color: colors.danger,
    bg: colors.dangerSoft,
    icon: "skull",
  },
];

export default function SingleplayerScreen() {
  const router = useRouter();
  const { user, isGuest, updateUserLocal } = useAuth();

  const [phase, setPhase] = useState<ScreenPhase>("MODE_SELECT");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [streak, setStreak] = useState(0);
  const [lives, setLives] = useState(3);
  const [highScore, setHighScore] = useState(0);
  const [isNewHighScore, setIsNewHighScore] = useState(false);

  const [loadingQuestion, setLoadingQuestion] = useState(false);
  const [question, setQuestion] = useState<SingleplayerQuestionResponse | null>(null);
  const [revealedAnswerId, setRevealedAnswerId] = useState<number | null>(null);
  const [commonPlayers, setCommonPlayers] = useState<PlayerOption[]>([]);

  const [timerSeconds, setTimerSeconds] = useState(MAX_TIME);
  const [selectedOptionId, setSelectedOptionId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [revealMode, setRevealMode] = useState(false);
  const [roundFeedback, setRoundFeedback] = useState<RoundFeedback>(null);
  const [lifeBonusEarned, setLifeBonusEarned] = useState(false);
  const [roundXP, setRoundXP] = useState<XPResult | null>(null);
  const [accumulatedXP, setAccumulatedXP] = useState(0);
  const [runXPResult, setRunXPResult] = useState<XPResult | null>(null);
  const [pendingGameOver, setPendingGameOver] = useState(false);

  const isActiveRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const nextTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const verifyingRef = useRef(false);
  const questionRef = useRef<SingleplayerQuestionResponse | null>(null);
  const difficultyRef = useRef<Difficulty>("easy");

  questionRef.current = question;
  difficultyRef.current = difficulty;

  useEffect(() => {
    isActiveRef.current = true;
    return () => {
      isActiveRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (nextTimeoutRef.current) clearTimeout(nextTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isGuest && user) {
      setHighScore(user.singleplayer_highscore || 0);
    } else {
      setHighScore(guestGameCache.getSingleplayerBest(difficulty));
    }
  }, [user, isGuest, difficulty, phase]);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (nextTimeoutRef.current) {
      clearTimeout(nextTimeoutRef.current);
      nextTimeoutRef.current = null;
    }
  }, []);

  const resetOnSessionExpired = useCallback(
    (message: string) => {
      clearTimers();
      verifyingRef.current = false;
      sessionIdRef.current = null;
      setStreak(0);
      setLives(3);
      setSubmitting(false);
      setRevealMode(false);
      setRoundFeedback(null);
      setQuestion(null);
      setPhase("MODE_SELECT");
      Alert.alert("Session Expired", message);
    },
    [clearTimers]
  );

  const finishRun = useCallback(
    (finalStreak: number, finalRunXP: XPResult | null, newRecord: boolean) => {
      clearTimers();
      setStreak(finalStreak);
      setRunXPResult(finalRunXP);
      if (newRecord) setIsNewHighScore(true);
      setPendingGameOver(false);
      setPhase("GAME_OVER");
      maybeShowInterstitial();
    },
    [clearTimers]
  );

  const fetchNextQuestion = useCallback(
    async (opts?: { chosenDiff?: Difficulty; newSession?: boolean }) => {
      if (!isActiveRef.current) return;
      clearTimers();
      verifyingRef.current = false;

      const diff = opts?.chosenDiff ?? difficultyRef.current;
      setLoadingQuestion(true);
      setSelectedOptionId(null);
      setSubmitting(false);
      setRevealMode(false);
      setRoundFeedback(null);
      setRevealedAnswerId(null);
      setCommonPlayers([]);
      setRoundXP(null);
      setLifeBonusEarned(false);
      setPendingGameOver(false);
      setTimerSeconds(MAX_TIME);

      try {
        const data = await gameApi.getSingleplayerQuestion(diff, {
          sessionId: opts?.newSession ? null : sessionIdRef.current,
          newSession: opts?.newSession,
        });
        if (!isActiveRef.current) return;

        sessionIdRef.current = data.sessionId;
        setLives(data.lives);
        setStreak(data.streak);
        setQuestion(data);
      } catch (err) {
        if (!isActiveRef.current) return;
        if (err instanceof ApiClientError && err.status === 410) {
          resetOnSessionExpired("Your singleplayer session expired. Please start a new run.");
          return;
        }
        Alert.alert(
          "Connection Error",
          err instanceof Error ? err.message : "Could not load question.",
          [
            { text: "Back", style: "cancel", onPress: () => setPhase("MODE_SELECT") },
            { text: "Retry", onPress: () => fetchNextQuestion(opts) },
          ]
        );
      } finally {
        if (isActiveRef.current) setLoadingQuestion(false);
      }
    },
    [clearTimers, resetOnSessionExpired]
  );

  const startGame = useCallback(
    (chosenDifficulty: Difficulty) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      sessionIdRef.current = null;
      difficultyRef.current = chosenDifficulty;
      setDifficulty(chosenDifficulty);
      setLives(3);
      setStreak(0);
      setIsNewHighScore(false);
      setAccumulatedXP(0);
      setRunXPResult(null);
      setPhase("PLAYING");
      fetchNextQuestion({ chosenDiff: chosenDifficulty, newSession: true });
    },
    [fetchNextQuestion]
  );

  const submitAnswer = useCallback(
    async (optionId: number | null) => {
      const currentQ = questionRef.current;
      if (!currentQ || verifyingRef.current || !isActiveRef.current) return;

      verifyingRef.current = true;
      clearTimers();
      setSelectedOptionId(optionId);
      setSubmitting(true);

      try {
        const data = await gameApi.verifyAnswer<SingleplayerVerifyResponse>(
          currentQ.questionId,
          optionId
        );
        if (!isActiveRef.current) return;

        const prevLives = lives;
        setRevealedAnswerId(data.correctAnswer.id);
        setCommonPlayers(data.commonPlayersDetails || []);
        setStreak(data.streak);
        setLives(data.lives);
        setAccumulatedXP(data.accumulatedXP || 0);
        setSubmitting(false);
        setRevealMode(true);

        if (data.isCorrect) {
          const restored = data.streak > 0 && data.streak % 5 === 0 && data.lives > prevLives;
          setLifeBonusEarned(restored);
          setRoundFeedback("CORRECT");
          setRoundXP(data.xpResult);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          if (data.xpResult?.leveledUp) {
            sounds.levelUp();
          } else if (data.streak > 0 && data.streak % 5 === 0) {
            sounds.streak();
          } else {
            sounds.correct();
          }

          if (data.newHighScore) {
            setIsNewHighScore(true);
            if (typeof data.highScore === "number") setHighScore(data.highScore);
          }

          if (!isGuest && user) {
            const patch: Partial<typeof user> = {};
            if (data.xpResult) {
              patch.xp = data.xpResult.newXP;
              patch.level = data.xpResult.newLevel;
            }
            if (data.newHighScore && typeof data.highScore === "number") {
              patch.singleplayer_highscore = data.highScore;
            }
            if (Object.keys(patch).length > 0) updateUserLocal(patch);
          } else if (guestGameCache.setSingleplayerBest(difficultyRef.current, data.streak)) {
            setIsNewHighScore(true);
            setHighScore(data.streak);
          }
        } else {
          setRoundFeedback(data.timedOut ? "TIMEOUT" : "INCORRECT");
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          if (data.timedOut) sounds.timeout();
          else sounds.wrong();
        }

        if (data.gameOver) {
          setPendingGameOver(true);
          setRunXPResult(data.runXPResult);
          nextTimeoutRef.current = setTimeout(() => {
            if (isActiveRef.current) {
              finishRun(data.streak, data.runXPResult, data.newHighScore);
            }
          }, 2600);
        } else {
          nextTimeoutRef.current = setTimeout(() => {
            if (isActiveRef.current) {
              fetchNextQuestion();
            }
          }, 2400);
        }
      } catch (err) {
        if (!isActiveRef.current) return;
        if (err instanceof ApiClientError && err.status === 404) {
          resetOnSessionExpired(
            "Your game session expired (server restarted or timed out). Please start a new run."
          );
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
    [clearTimers, fetchNextQuestion, finishRun, isGuest, lives, resetOnSessionExpired, updateUserLocal, user]
  );

  // Countdown effect
  useEffect(() => {
    if (phase !== "PLAYING" || revealMode || submitting || loadingQuestion || !question) {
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
  }, [phase, revealMode, submitting, loadingQuestion, question, submitAnswer]);

  const handleBackPress = () => {
    if (phase === "PLAYING" && streak > 0) {
      Alert.alert("Leave Run?", "Your current streak will end if you go back.", [
        { text: "Keep Playing", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: () => {
            clearTimers();
            setPhase("MODE_SELECT");
          },
        },
      ]);
      return;
    }
    if (phase !== "MODE_SELECT") {
      clearTimers();
      setPhase("MODE_SELECT");
      return;
    }
    router.back();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <GameTopBar
          title="SINGLEPLAYER"
          subtitle={
            phase === "PLAYING"
              ? `${difficulty.toUpperCase()} MODE`
              : "3-LIFE CONNECTION STREAK"
          }
          onBack={handleBackPress}
          right={
            phase === "PLAYING" ? (
              <View style={styles.hudRight}>
                <View style={styles.streakPill}>
                  <Ionicons name="flame" size={14} color={colors.secondary} />
                  <Text style={styles.streakPillText}>{streak}</Text>
                </View>
              </View>
            ) : (
              <View style={styles.bestPill}>
                <Ionicons name="trophy" size={13} color={colors.secondary} />
                <Text style={styles.bestPillText}>BEST {highScore}</Text>
              </View>
            )
          }
        />

        {/* ─── MODE SELECT ─── */}
        {phase === "MODE_SELECT" && (
          <View style={styles.sectionGap}>
            <View style={styles.heroCard}>
              <Text style={styles.heroEyebrow}>CHOOSE DIFFICULTY</Text>
              <Text style={styles.heroTitle}>Find the shared player</Text>
              <Text style={styles.heroDesc}>
                Pick the footballer who played for both clubs within 15 seconds. You start
                with 3 lives and earn +1 life every 5 streak.
              </Text>
            </View>

            <View style={styles.diffList}>
              {DIFFICULTIES.map((d) => (
                <Pressable
                  key={d.id}
                  style={({ pressed }) => [styles.diffCard, pressed && styles.cardPressed]}
                  onPress={() => startGame(d.id)}
                >
                  <View style={[styles.diffIcon, { backgroundColor: d.bg }]}>
                    <Ionicons name={d.icon} size={22} color={d.color} />
                  </View>
                  <View style={styles.diffText}>
                    <View style={styles.diffTitleRow}>
                      <Text style={styles.diffTitle}>{d.title}</Text>
                      <View style={[styles.xpTag, { backgroundColor: d.bg }]}>
                        <Text style={[styles.xpTagText, { color: d.color }]}>
                          {d.xpLabel}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.diffSubtitle}>{d.subtitle}</Text>
                  </View>
                  <Ionicons name="play-circle" size={26} color={d.color} />
                </Pressable>
              ))}
            </View>

            {isGuest && (
              <View style={styles.guestNote}>
                <Ionicons name="information-circle-outline" size={16} color={colors.info} />
                <Text style={styles.guestNoteText}>
                  Playing as Guest: streaks work locally. Sign in with a free account to earn
                  XP and save your all-time high score.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* ─── PLAYING ─── */}
        {phase === "PLAYING" && (
          <View style={styles.sectionGap}>
            {/* Hearts + Timer */}
            <View style={styles.statusRow}>
              <View style={styles.heartsRow}>
                {[0, 1, 2].map((i) => (
                  <Ionicons
                    key={i}
                    name={i < lives ? "heart" : "heart-outline"}
                    size={20}
                    color={i < lives ? colors.danger : colors.textDim}
                  />
                ))}
              </View>
              <Text style={styles.metaBest}>BEST: {Math.max(highScore, streak)}</Text>
            </View>

            <TimerBar seconds={timerSeconds} maxSeconds={MAX_TIME} />

            {loadingQuestion || !question ? (
              <View style={styles.loaderBox}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.loaderText}>Scouting next matchup...</Text>
              </View>
            ) : (
              <>
                <TeamMatchupCard team1={question.team1} team2={question.team2} />

                <View style={styles.optionsList}>
                  {question.options.map((opt, idx) => {
                    const meta = [opt.position, opt.country].filter(Boolean).join(" · ");
                    return (
                      <OptionButton
                        key={opt.id}
                        index={idx}
                        title={opt.name}
                        subtitle={revealMode ? meta : null}
                        revealMode={revealMode}
                        isSelected={selectedOptionId === opt.id}
                        isCorrectAnswer={revealedAnswerId === opt.id}
                        verifying={submitting}
                        disabled={loadingQuestion || submitting}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          submitAnswer(opt.id);
                        }}
                      />
                    );
                  })}
                </View>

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
                        color={
                          roundFeedback === "CORRECT" ? colors.primary : colors.danger
                        }
                      />
                      <Text style={styles.feedbackText}>
                        {roundFeedback === "CORRECT"
                          ? lifeBonusEarned
                            ? "Correct! +1 Life Restored!"
                            : "Spot on! Streak continues."
                          : roundFeedback === "TIMEOUT"
                            ? "Time's up! -1 Life"
                            : "Wrong pick! -1 Life"}
                      </Text>
                    </View>

                    <XPToastBanner xpResult={roundXP} />

                    <CommonPlayersDrawer
                      players={commonPlayers}
                      correctAnswerId={revealedAnswerId ?? undefined}
                    />

                    <Pressable
                      style={styles.nextBtn}
                      onPress={() => {
                        if (pendingGameOver) {
                          finishRun(streak, runXPResult, isNewHighScore);
                        } else {
                          fetchNextQuestion();
                        }
                      }}
                    >
                      <Text style={styles.nextBtnText}>
                        {pendingGameOver ? "View Final Results" : "Next Question"}
                      </Text>
                      <Ionicons name="arrow-forward" size={16} color={colors.bgDark} />
                    </Pressable>
                  </View>
                )}
              </>
            )}
          </View>
        )}

        {/* ─── GAME OVER ─── */}
        {phase === "GAME_OVER" && (
          <View style={styles.gameOverCard}>
            <View style={styles.trophyWrap}>
              <Ionicons
                name={isNewHighScore ? "trophy" : "football"}
                size={38}
                color={colors.secondary}
              />
            </View>
            <Text style={styles.gameOverTitle}>
              {isNewHighScore ? "NEW HIGH SCORE!" : "FULL TIME"}
            </Text>
            <Text style={styles.gameOverSubtitle}>
              {difficulty.toUpperCase()} Difficulty Run Complete
            </Text>

            <View style={styles.summaryRow}>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLabel}>STREAK</Text>
                <Text style={[styles.summaryVal, { color: colors.primary }]}>{streak}</Text>
              </View>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLabel}>ALL-TIME BEST</Text>
                <Text style={[styles.summaryVal, { color: colors.secondary }]}>
                  {Math.max(highScore, streak)}
                </Text>
              </View>
              {!isGuest && (
                <View style={styles.summaryBox}>
                  <Text style={styles.summaryLabel}>RUN XP</Text>
                  <Text style={[styles.summaryVal, { color: colors.info }]}>
                    +{accumulatedXP}
                  </Text>
                </View>
              )}
            </View>

            <XPToastBanner xpResult={runXPResult} />

            <Pressable
              style={styles.primaryCta}
              onPress={() => startGame(difficulty)}
            >
              <Ionicons name="refresh" size={18} color={colors.bgDark} />
              <Text style={styles.primaryCtaText}>Play Again ({difficulty.toUpperCase()})</Text>
            </Pressable>

            <View style={styles.secondaryRow}>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => setPhase("MODE_SELECT")}
              >
                <Text style={styles.secondaryBtnText}>Change Difficulty</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={() => router.back()}>
                <Text style={styles.secondaryBtnText}>Main Menu</Text>
              </Pressable>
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
  hudRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  streakPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.secondarySoft,
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.35)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  streakPillText: {
    fontSize: 13,
    fontWeight: "900",
    color: colors.secondary,
  },
  bestPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  bestPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.secondary,
  },
  heroCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 6,
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
    color: colors.primary,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: colors.text,
  },
  heroDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  diffList: {
    gap: spacing.sm,
  },
  diffCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  cardPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  diffIcon: {
    width: 46,
    height: 46,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  diffText: {
    flex: 1,
    gap: 2,
  },
  diffTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  diffTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.text,
  },
  diffSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
  },
  xpTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  xpTagText: {
    fontSize: 10,
    fontWeight: "900",
  },
  guestNote: {
    flexDirection: "row",
    gap: spacing.sm,
    backgroundColor: colors.infoSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.25)",
    padding: spacing.md,
    alignItems: "flex-start",
  },
  guestNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heartsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  metaBest: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.textMuted,
  },
  loaderBox: {
    paddingVertical: 56,
    alignItems: "center",
    gap: spacing.md,
  },
  loaderText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textMuted,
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
  gameOverCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  trophyWrap: {
    width: 72,
    height: 72,
    borderRadius: radii.full,
    backgroundColor: colors.secondarySoft,
    borderWidth: 1.5,
    borderColor: "rgba(251, 191, 36, 0.4)",
    alignItems: "center",
    justifyContent: "center",
  },
  gameOverTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: 1,
  },
  gameOverSubtitle: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
    marginTop: -6,
  },
  summaryRow: {
    flexDirection: "row",
    gap: spacing.sm,
    width: "100%",
  },
  summaryBox: {
    flex: 1,
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: "center",
  },
  summaryLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.textDim,
  },
  summaryVal: {
    fontSize: 20,
    fontWeight: "900",
    marginTop: 2,
  },
  primaryCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 14,
    width: "100%",
  },
  primaryCtaText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
  secondaryRow: {
    flexDirection: "row",
    gap: spacing.sm,
    width: "100%",
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.textMuted,
  },
});
