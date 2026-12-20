import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { PlayerOption, TeamInfo, XPResult } from "../api/gameApi";
import { colors, radii, spacing } from "../theme/theme";
import { getClubPalette } from "../utils/clubColors";

function getClubMonogram(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => !["fc", "cf", "sc", "ac", "as", "de", "la", "club", "football", "sd", "sad"].includes(w.toLowerCase()));
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return (words[0] || name).slice(0, 3).toUpperCase();
}

export function GameTopBar({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.topBar}>
      <Pressable
        style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.75 }]}
        onPress={onBack}
        hitSlop={8}
      >
        <Ionicons name="arrow-back" size={18} color={colors.text} />
      </Pressable>
      <View style={styles.topBarCenter}>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.topBarSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.topBarRight}>{right}</View>
    </View>
  );
}

export function TimerBar({
  seconds,
  maxSeconds,
}: {
  seconds: number;
  maxSeconds: number;
}) {
  const pct = Math.max(0, Math.min(100, (seconds / maxSeconds) * 100));
  const isUrgent = seconds <= 5 && seconds > 0;
  const barColor =
    seconds <= 5 ? colors.danger : seconds <= Math.ceil(maxSeconds * 0.4) ? colors.secondary : colors.primary;

  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (isUrgent) {
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.09, duration: 130, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
      ]).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [seconds, isUrgent, pulseAnim]);

  return (
    <View style={styles.timerWrap}>
      <View style={styles.timerTrack}>
        <View style={[styles.timerFill, { width: `${pct}%`, backgroundColor: barColor }]} />
      </View>
      <Animated.View
        style={[
          styles.timerPill,
          { borderColor: barColor, transform: [{ scale: pulseAnim }] },
        ]}
      >
        <Ionicons name="time-outline" size={13} color={barColor} />
        <Text style={[styles.timerText, { color: barColor }]}>{seconds}s</Text>
      </Animated.View>
    </View>
  );
}

export function TeamMatchupCard({
  team1,
  team2,
  prompt = "WHO PLAYED FOR BOTH CLUBS?",
}: {
  team1: TeamInfo;
  team2: TeamInfo;
  prompt?: string;
}) {
  const p1 = getClubPalette(team1.name);
  const p2 = getClubPalette(team2.name);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.96)).current;

  useEffect(() => {
    fadeAnim.setValue(0);
    scaleAnim.setValue(0.96);
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 240, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, friction: 7, tension: 90, useNativeDriver: true }),
    ]).start();
  }, [team1.name, team2.name, fadeAnim, scaleAnim]);

  return (
    <Animated.View
      style={[
        styles.matchupCard,
        { opacity: fadeAnim, transform: [{ scale: scaleAnim }] },
      ]}
    >
      <Text style={styles.matchupPrompt}>{prompt}</Text>
      <View style={styles.matchupRow}>
        <View style={styles.clubCol}>
          <View
            style={[
              styles.clubCrest,
              { backgroundColor: p1.bg, borderColor: p1.border },
            ]}
          >
            <Text style={[styles.clubMonogram, { color: p1.text }]}>
              {getClubMonogram(team1.name)}
            </Text>
          </View>
          <Text style={styles.clubName} numberOfLines={2}>
            {team1.name}
          </Text>
          {team1.league ? (
            <Text style={styles.clubLeague} numberOfLines={1}>
              {team1.league}
            </Text>
          ) : null}
        </View>

        <View style={styles.crossBadge}>
          <Ionicons name="close" size={18} color={colors.secondary} />
        </View>

        <View style={styles.clubCol}>
          <View
            style={[
              styles.clubCrest,
              { backgroundColor: p2.bg, borderColor: p2.border },
            ]}
          >
            <Text style={[styles.clubMonogram, { color: p2.text }]}>
              {getClubMonogram(team2.name)}
            </Text>
          </View>
          <Text style={styles.clubName} numberOfLines={2}>
            {team2.name}
          </Text>
          {team2.league ? (
            <Text style={styles.clubLeague} numberOfLines={1}>
              {team2.league}
            </Text>
          ) : null}
        </View>
      </View>
    </Animated.View>
  );
}

const OPTION_LETTERS = ["A", "B", "C", "D"];

export function OptionButton({
  index,
  title,
  subtitle,
  revealMode,
  isSelected,
  isCorrectAnswer,
  verifying,
  disabled,
  onPress,
}: {
  index: number;
  title: string;
  subtitle?: string | null;
  revealMode: boolean;
  isSelected: boolean;
  isCorrectAnswer: boolean;
  verifying?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  let cardStyle: ViewStyle = styles.optionDefault;
  let badgeBg: string = colors.bgDark;
  let badgeColor: string = colors.textMuted;
  let trailingIcon: keyof typeof Ionicons.glyphMap | null = null;
  let trailingColor: string = colors.primary;

  if (revealMode) {
    if (isCorrectAnswer) {
      cardStyle = styles.optionCorrect;
      badgeBg = colors.primary;
      badgeColor = colors.bgDark;
      trailingIcon = "checkmark-circle";
      trailingColor = colors.primary;
    } else if (isSelected) {
      cardStyle = styles.optionWrong;
      badgeBg = colors.danger;
      badgeColor = colors.white;
      trailingIcon = "close-circle";
      trailingColor = colors.danger;
    } else {
      cardStyle = styles.optionDimmed;
    }
  } else if (isSelected) {
    cardStyle = styles.optionSelected;
    badgeBg = colors.primarySoft;
    badgeColor = colors.primary;
  }

  return (
    <Pressable
      style={({ pressed }) => [
        styles.optionBtn,
        cardStyle,
        pressed && !disabled && !revealMode && styles.optionPressed,
      ]}
      onPress={onPress}
      disabled={disabled || revealMode}
    >
      <View style={[styles.optionLetter, { backgroundColor: badgeBg }]}>
        <Text style={[styles.optionLetterText, { color: badgeColor }]}>
          {OPTION_LETTERS[index] || String(index + 1)}
        </Text>
      </View>
      <View style={styles.optionTextWrap}>
        <Text style={styles.optionTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.optionSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {verifying && isSelected && !revealMode ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : trailingIcon ? (
        <Ionicons name={trailingIcon} size={22} color={trailingColor} />
      ) : null}
    </Pressable>
  );
}

export function XPToastBanner({ xpResult }: { xpResult: XPResult | null }) {
  const scaleAnim = useRef(new Animated.Value(0.88)).current;

  useEffect(() => {
    if (xpResult && xpResult.xpAwarded > 0) {
      scaleAnim.setValue(0.88);
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 6,
        tension: 110,
        useNativeDriver: true,
      }).start();
    }
  }, [xpResult, scaleAnim]);

  if (!xpResult || xpResult.xpAwarded <= 0) return null;

  return (
    <Animated.View
      style={[
        styles.xpBanner,
        xpResult.leveledUp && styles.xpBannerLevelUp,
        { transform: [{ scale: scaleAnim }] },
      ]}
    >
      <Ionicons
        name={xpResult.leveledUp ? "sparkles" : "star"}
        size={16}
        color={colors.secondary}
      />
      <Text style={styles.xpBannerText}>+{xpResult.xpAwarded} XP</Text>
      {xpResult.leveledUp ? (
        <View style={styles.levelUpPill}>
          <Text style={styles.levelUpPillText}>LEVEL {xpResult.newLevel}!</Text>
        </View>
      ) : (
        <Text style={styles.xpBannerMeta}>Lv.{xpResult.newLevel}</Text>
      )}
    </Animated.View>
  );
}

export function CommonPlayersDrawer({
  players,
  correctAnswerId,
}: {
  players?: PlayerOption[];
  correctAnswerId?: number;
}) {
  const [expanded, setExpanded] = useState(false);

  if (!players || players.length <= 1) return null;

  const others = players.filter((p) => p.id !== correctAnswerId);
  if (others.length === 0) return null;

  return (
    <View style={styles.commonCard}>
      <Pressable
        style={styles.commonHeader}
        onPress={() => setExpanded((prev) => !prev)}
      >
        <View style={styles.commonHeaderLeft}>
          <Ionicons name="people-outline" size={16} color={colors.info} />
          <Text style={styles.commonHeaderText}>
            {others.length} other common player{others.length > 1 ? "s" : ""}
          </Text>
        </View>
        <Ionicons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={16}
          color={colors.textMuted}
        />
      </Pressable>
      {expanded ? (
        <View style={styles.commonList}>
          {others.slice(0, 12).map((p) => (
            <View key={p.id} style={styles.commonChip}>
              <Text style={styles.commonChipName}>{p.name}</Text>
              {p.position ? (
                <Text style={styles.commonChipMeta}>{p.position}</Text>
              ) : null}
            </View>
          ))}
          {others.length > 12 ? (
            <Text style={styles.commonMore}>+{others.length - 12} more</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  topBarCenter: {
    flex: 1,
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: 0.4,
  },
  topBarSubtitle: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textMuted,
  },
  topBarRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  timerWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  timerTrack: {
    flex: 1,
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  timerFill: {
    height: "100%",
    borderRadius: radii.full,
  },
  timerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    minWidth: 58,
    justifyContent: "center",
  },
  timerText: {
    fontSize: 12,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  matchupCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  matchupPrompt: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    color: colors.primary,
    textAlign: "center",
  },
  matchupRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  clubCol: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  clubCrest: {
    width: 52,
    height: 52,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
    borderWidth: 1.5,
    borderColor: colors.borderBright,
    alignItems: "center",
    justifyContent: "center",
  },
  clubCrestAlt: {
    backgroundColor: colors.secondarySoft,
    borderColor: "rgba(251, 191, 36, 0.35)",
  },
  clubMonogram: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.primary,
    letterSpacing: 0.5,
  },
  clubName: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.text,
    textAlign: "center",
    minHeight: 34,
  },
  clubLeague: {
    fontSize: 10,
    fontWeight: "600",
    color: colors.textMuted,
    textAlign: "center",
  },
  crossBadge: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  optionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    borderRadius: radii.lg,
    borderWidth: 1.5,
  },
  optionDefault: {
    backgroundColor: colors.card,
    borderColor: colors.border,
  },
  optionSelected: {
    backgroundColor: colors.cardElevated,
    borderColor: colors.primary,
  },
  optionCorrect: {
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    borderColor: colors.primary,
  },
  optionWrong: {
    backgroundColor: "rgba(244, 63, 94, 0.16)",
    borderColor: colors.danger,
  },
  optionDimmed: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    opacity: 0.45,
  },
  optionPressed: {
    transform: [{ scale: 0.99 }],
    backgroundColor: colors.cardElevated,
  },
  optionLetter: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  optionLetterText: {
    fontSize: 12,
    fontWeight: "900",
  },
  optionTextWrap: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
  },
  optionSubtitle: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textMuted,
    marginTop: 1,
  },
  xpBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.secondarySoft,
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.35)",
    borderRadius: radii.md,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
  },
  xpBannerLevelUp: {
    backgroundColor: "rgba(251, 191, 36, 0.22)",
    borderColor: colors.secondary,
  },
  xpBannerText: {
    fontSize: 13,
    fontWeight: "900",
    color: colors.secondary,
  },
  xpBannerMeta: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
  },
  levelUpPill: {
    backgroundColor: colors.secondary,
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  levelUpPillText: {
    fontSize: 10,
    fontWeight: "900",
    color: colors.bgDark,
  },
  commonCard: {
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  commonHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  commonHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  commonHeaderText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.info,
  },
  commonList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  commonChip: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  commonChipName: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.text,
  },
  commonChipMeta: {
    fontSize: 10,
    color: colors.textDim,
  },
  commonMore: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
    alignSelf: "center",
    paddingHorizontal: 4,
  },
});
