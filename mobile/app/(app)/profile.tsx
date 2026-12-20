import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { gameApi } from "../../src/api/gameApi";
import { GameTopBar } from "../../src/components/GameUI";
import { useAuth } from "../../src/context/AuthContext";
import { colors, radii, spacing } from "../../src/theme/theme";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase() || "?";
}

export default function ProfileScreen() {
  const router = useRouter();
  const { user, isGuest, guestName, refreshProfile, logout, deleteAccount } = useAuth();

  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dailySolved, setDailySolved] = useState(0);

  const loadExtras = useCallback(async () => {
    if (isGuest || !user) return;
    try {
      const history = await gameApi.getDailyHistory();
      const solved = Object.values(history.attempts || {}).filter(
        (a) => a.result === "CORRECT"
      ).length;
      setDailySolved(solved);
    } catch {
      // Non-fatal
    }
  }, [isGuest, user]);

  useEffect(() => {
    loadExtras();
  }, [loadExtras]);

  const onRefresh = async () => {
    if (isGuest || !user) return;
    setRefreshing(true);
    try {
      await Promise.all([refreshProfile(), loadExtras()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "This permanently deletes your CrossTeam Clash profile, MMR, XP, and daily history. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Permanently",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteAccount();
            } catch (err) {
              Alert.alert(
                "Error",
                err instanceof Error ? err.message : "Could not delete account."
              );
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  const displayName = user?.username || guestName || "Guest";
  const wins = user?.wins || 0;
  const losses = user?.losses || 0;
  const totalMatches = wins + losses;
  const winRate = totalMatches > 0 ? Math.round((wins / totalMatches) * 100) : 0;
  const xpProgress = (user?.xp || 0) % 100;
  const mmrProgress = (user?.mmr || 1000) % 100;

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
        <GameTopBar
          title="PROFILE"
          subtitle={isGuest ? "GUEST SESSION" : "PLAYER CAREER"}
          onBack={() => router.back()}
        />

        {/* Hero Identity Card */}
        <View style={styles.heroCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(displayName)}</Text>
          </View>
          <Text style={styles.username}>{displayName}</Text>
          {!isGuest && user?.email ? (
            <Text style={styles.email}>{user.email}</Text>
          ) : null}
          <View style={styles.leaguePill}>
            <Ionicons name="shield" size={14} color={colors.secondary} />
            <Text style={styles.leaguePillText}>
              {isGuest
                ? "Guest Mode"
                : `${user?.league || "Bronze V"} · Level ${user?.level || 1}`}
            </Text>
          </View>
        </View>

        {isGuest ? (
          <View style={styles.guestCard}>
            <Text style={styles.guestTitle}>Unlock Your Full Career</Text>
            <Text style={styles.guestDesc}>
              Create a free account to play Ranked 1v1 Multiplayer, climb global MMR
              leagues, earn XP, and sync your Daily Challenge archive across Web and Mobile.
            </Text>
            <Pressable style={styles.primaryBtn} onPress={logout}>
              <Text style={styles.primaryBtnText}>Sign In or Register</Text>
            </Pressable>
          </View>
        ) : (
          user && (
            <>
              {/* XP & MMR Progress Bars */}
              <View style={styles.progressCard}>
                <View style={styles.barHeader}>
                  <Text style={styles.barLabel}>LEVEL {user.level || 1} XP</Text>
                  <Text style={[styles.barValue, { color: colors.primary }]}>
                    {xpProgress} / 100 XP ({user.xp || 0} total)
                  </Text>
                </View>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      { width: `${xpProgress}%`, backgroundColor: colors.primary },
                    ]}
                  />
                </View>

                <View style={[styles.barHeader, { marginTop: spacing.sm }]}>
                  <Text style={styles.barLabel}>RANKED DIVISION</Text>
                  <Text style={[styles.barValue, { color: colors.secondary }]}>
                    {user.mmr} MMR · {100 - mmrProgress} to next tier
                  </Text>
                </View>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      { width: `${mmrProgress}%`, backgroundColor: colors.secondary },
                    ]}
                  />
                </View>
              </View>

              {/* Career Stats Grid */}
              <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                  <Text style={styles.statLabel}>MMR RATING</Text>
                  <Text style={[styles.statVal, { color: colors.secondary }]}>
                    {user.mmr}
                  </Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statLabel}>ONLINE W / L</Text>
                  <Text style={styles.statVal}>
                    {wins} / {losses}
                  </Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statLabel}>WIN RATE</Text>
                  <Text style={[styles.statVal, { color: colors.info }]}>
                    {winRate}%
                  </Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statLabel}>SOLO BEST</Text>
                  <Text style={[styles.statVal, { color: colors.primary }]}>
                    {user.singleplayer_highscore || 0}
                  </Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statLabel}>PUZZLE BEST</Text>
                  <Text style={[styles.statVal, { color: colors.purple }]}>
                    {user.puzzle_best_streak || 0}
                  </Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statLabel}>DAILY SOLVED</Text>
                  <Text style={[styles.statVal, { color: colors.primary }]}>
                    {dailySolved}
                  </Text>
                </View>
              </View>

              {/* Account Actions */}
              <View style={styles.actionsCard}>
                <Pressable style={styles.logoutBtn} onPress={logout}>
                  <Ionicons name="log-out-outline" size={18} color={colors.text} />
                  <Text style={styles.logoutText}>Log Out</Text>
                </Pressable>
                <Pressable
                  style={styles.deleteBtn}
                  onPress={handleDeleteAccount}
                  disabled={deleting}
                >
                  {deleting ? (
                    <ActivityIndicator size="small" color={colors.danger} />
                  ) : (
                    <>
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      <Text style={styles.deleteText}>Delete Account Permanently</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </>
          )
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
  heroCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
    gap: 6,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  avatarText: {
    fontSize: 24,
    fontWeight: "900",
    color: colors.bgDark,
  },
  username: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.text,
  },
  email: {
    fontSize: 12,
    color: colors.textMuted,
  },
  leaguePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.secondarySoft,
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.35)",
    borderRadius: radii.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginTop: 4,
  },
  leaguePillText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.secondary,
  },
  guestCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  guestTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
  },
  guestDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    alignItems: "center",
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
  progressCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 8,
  },
  barHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  barLabel: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    color: colors.textMuted,
  },
  barValue: {
    fontSize: 11,
    fontWeight: "800",
  },
  track: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: radii.full,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  statCard: {
    width: "48.5%",
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 4,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.textDim,
  },
  statVal: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.text,
  },
  actionsCard: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 13,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
  },
  deleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "rgba(244, 63, 94, 0.3)",
    paddingVertical: 12,
  },
  deleteText: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.danger,
  },
});
