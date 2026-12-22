import React, { useEffect, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { AdBanner } from "../../src/components/AdBanner";
import {
  HowToPlayModal,
  hasSeenHowToPlay,
  markHowToPlaySeen,
} from "../../src/components/HowToPlayModal";
import { useAuth } from "../../src/context/AuthContext";
import { colors, radii, spacing } from "../../src/theme/theme";
import { initSoundPreferences, toggleSoundEnabled } from "../../src/utils/sounds";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "?";
}

interface ModeCardProps {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  accentColor: string;
  accentBg: string;
  badge: string;
  locked?: boolean;
  onPress: () => void;
}

function ModeCard({
  title,
  subtitle,
  icon,
  accentColor,
  accentBg,
  badge,
  locked,
  onPress,
}: ModeCardProps) {
  return (
    <Pressable
      style={({ pressed }) => [styles.modeCard, pressed && styles.modeCardPressed]}
      onPress={onPress}
    >
      <View style={[styles.modeIconWrap, { backgroundColor: accentBg }]}>
        <Ionicons name={locked ? "lock-closed" : icon} size={22} color={accentColor} />
      </View>
      <View style={styles.modeTextWrap}>
        <View style={styles.modeTitleRow}>
          <Text style={styles.modeTitle}>{title}</Text>
          <View style={[styles.badge, { backgroundColor: accentBg }]}>
            <Text style={[styles.badgeText, { color: accentColor }]}>{badge}</Text>
          </View>
        </View>
        <Text style={styles.modeSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
    </Pressable>
  );
}

export default function MainMenuScreen() {
  const router = useRouter();
  const { user, isGuest, guestName, logout, refreshProfile } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [showHowTo, setShowHowTo] = useState(false);

  useEffect(() => {
    initSoundPreferences().then(setSoundOn).catch(() => {});
    hasSeenHowToPlay().then((seen) => {
      if (!seen) setShowHowTo(true);
    });
  }, []);

  const handleCloseHowTo = () => {
    setShowHowTo(false);
    markHowToPlaySeen();
  };

  const handleToggleSound = async () => {
    Haptics.selectionAsync().catch(() => {});
    const next = await toggleSoundEnabled();
    setSoundOn(next);
  };

  const displayName = user?.username || guestName || "Player";
  const xpProgress = (user?.xp || 0) % 100;

  const onRefresh = async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      await refreshProfile();
    } finally {
      setRefreshing(false);
    }
  };

  const openRoute = (
    route:
      | "/(app)/singleplayer"
      | "/(app)/daily"
      | "/(app)/puzzle"
      | "/(app)/multiplayer"
      | "/(app)/leaderboard"
      | "/(app)/profile"
  ) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push(route);
  };

  const handleMultiplayerTap = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (isGuest) {
      Alert.alert(
        "Account Required",
        "Online 1v1 Multiplayer requires a free account so your MMR and online matches stay protected. Sign out of guest mode to register or log in?",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Go to Login", onPress: () => logout() },
        ]
      );
      return;
    }
    router.push("/(app)/multiplayer");
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          user ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          ) : undefined
        }
      >
        {/* Top Navbar */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <Image
              source={require("../../assets/icon.png")}
              style={styles.brandIcon}
            />
            <Text style={styles.brandTitle}>
              CROSSTEAM <Text style={{ color: colors.secondary }}>CLASH</Text>
            </Text>
          </View>
          <View style={styles.topActions}>
            <Pressable
              style={styles.iconActionBtn}
              onPress={handleToggleSound}
              hitSlop={6}
            >
              <Ionicons
                name={soundOn ? "volume-high" : "volume-mute"}
                size={16}
                color={soundOn ? colors.primary : colors.textDim}
              />
            </Pressable>
            <Pressable
              style={styles.iconActionBtn}
              onPress={() => setShowHowTo(true)}
              hitSlop={6}
            >
              <Ionicons name="help-circle-outline" size={17} color={colors.textMuted} />
            </Pressable>
            <Pressable style={styles.logoutBtn} onPress={logout}>
              <Ionicons name="log-out-outline" size={16} color={colors.danger} />
            </Pressable>
          </View>
        </View>

        {/* Player Profile Summary Card (tap to open full Profile) */}
        <Pressable
          style={({ pressed }) => [styles.profileCard, pressed && styles.modeCardPressed]}
          onPress={() => openRoute("/(app)/profile")}
        >
          <View style={styles.profileTop}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{getInitials(displayName)}</Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={styles.profileName}>{displayName}</Text>
              <Text style={styles.profileMeta}>
                {isGuest
                  ? "Guest Session (Tap for Profile)"
                  : `${user?.league || "Bronze V"} · Level ${user?.level || 1}`}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
          </View>

          {!isGuest && user && (
            <>
              <View style={styles.statsGrid}>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>MMR</Text>
                  <Text style={[styles.statValue, { color: colors.secondary }]}>{user.mmr}</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>W / L</Text>
                  <Text style={styles.statValue}>
                    {user.wins} / {user.losses}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>SP BEST</Text>
                  <Text style={[styles.statValue, { color: colors.primary }]}>
                    {user.singleplayer_highscore || 0}
                  </Text>
                </View>
              </View>

              <View style={styles.xpRow}>
                <Text style={styles.xpLabel}>XP PROGRESS</Text>
                <Text style={styles.xpValue}>{xpProgress} / 100 XP</Text>
              </View>
              <View style={styles.xpTrack}>
                <View style={[styles.xpFill, { width: `${xpProgress}%` }]} />
              </View>
            </>
          )}
        </Pressable>

        {/* Solo & Daily Modes */}
        <Text style={styles.sectionHeader}>SOLO & CHALLENGES</Text>
        <View style={styles.modeList}>
          <ModeCard
            title="Singleplayer"
            subtitle="Easy, Normal & Hard 3-life connection streak"
            icon="flash"
            accentColor={colors.primary}
            accentBg={colors.primarySoft}
            badge="PLAY"
            onPress={() => openRoute("/(app)/singleplayer")}
          />
          <ModeCard
            title="Daily Challenge"
            subtitle="Same global matchup + synced archive calendar"
            icon="calendar"
            accentColor={colors.secondary}
            accentBg={colors.secondarySoft}
            badge="LIVE"
            onPress={() => openRoute("/(app)/daily")}
          />
          <ModeCard
            title="Career Puzzle"
            subtitle="Guess the missing club from a transfer timeline"
            icon="git-branch"
            accentColor={colors.purple}
            accentBg={colors.purpleSoft}
            badge="PLAY"
            onPress={() => openRoute("/(app)/puzzle")}
          />
        </View>

        {/* Online Multiplayer & Rankings */}
        <Text style={styles.sectionHeader}>ONLINE ARENA & RANKINGS</Text>
        <View style={styles.modeList}>
          <ModeCard
            title="1v1 Quick, Ranked & Custom"
            subtitle={
              isGuest
                ? "Sign in with a free account to compete live"
                : "Live Socket.IO arena, private rooms & MMR climb"
            }
            icon="trophy"
            accentColor={colors.info}
            accentBg={colors.infoSoft}
            badge={isGuest ? "LOGIN" : "LIVE"}
            locked={isGuest}
            onPress={handleMultiplayerTap}
          />
          <ModeCard
            title="Global Leaderboard"
            subtitle="Top 10 Ranked MMR & Singleplayer streaks"
            icon="podium"
            accentColor={colors.secondary}
            accentBg={colors.secondarySoft}
            badge="TOP 10"
            onPress={() => openRoute("/(app)/leaderboard")}
          />
          <ModeCard
            title="Player Profile"
            subtitle="Division progress, career stats & account settings"
            icon="person-circle"
            accentColor={colors.primary}
            accentBg={colors.primarySoft}
            badge="STATS"
            onPress={() => openRoute("/(app)/profile")}
          />
        </View>

        <AdBanner />
      </ScrollView>

      <HowToPlayModal visible={showHowTo} onClose={handleCloseHowTo} />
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
    gap: spacing.lg,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  brandIcon: {
    width: 28,
    height: 28,
    borderRadius: 7,
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: 1,
    color: colors.text,
  },
  logoutBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: "rgba(244, 63, 94, 0.25)",
  },
  logoutText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.danger,
  },
  profileCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  profileTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.bgDark,
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: "900",
    color: colors.text,
  },
  profileMeta: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
    marginTop: 2,
  },
  statsGrid: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    alignItems: "center",
  },
  statLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.textDim,
  },
  statValue: {
    fontSize: 15,
    fontWeight: "900",
    color: colors.text,
    marginTop: 2,
  },
  xpRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  xpLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.textMuted,
  },
  xpValue: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.primary,
  },
  xpTrack: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.bgDark,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  xpFill: {
    height: "100%",
    backgroundColor: colors.primary,
    borderRadius: radii.full,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
    color: colors.textMuted,
    marginBottom: -spacing.sm,
  },
  modeList: {
    gap: spacing.sm,
  },
  modeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  modeCardPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  modeIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  modeTextWrap: {
    flex: 1,
    gap: 2,
  },
  modeTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  modeTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
  },
  modeSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
});
