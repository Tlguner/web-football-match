import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { gameApi } from "../../src/api/gameApi";
import { GameTopBar } from "../../src/components/GameUI";
import { API_BASE_URL } from "../../src/config/env";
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
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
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

  const openDeleteConfirmation = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setDeleteConfirmText("");
    setShowDeleteModal(true);
  };

  const confirmDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") return;
    setDeleting(true);
    try {
      await deleteAccount();
      setShowDeleteModal(false);
    } catch (err) {
      Alert.alert(
        "Error",
        err instanceof Error ? err.message : "Could not delete account."
      );
    } finally {
      setDeleting(false);
    }
  };

  const displayName = user?.username || guestName || "Guest";
  const isAdmin = !isGuest && Number(user?.is_admin) === 1;
  const wins = user?.wins || 0;
  const losses = user?.losses || 0;
  const totalMatches = wins + losses;
  const winRate = totalMatches > 0 ? Math.round((wins / totalMatches) * 100) : 0;
  const xpProgress = (user?.xp || 0) % 100;
  const mmrProgress = (user?.mmr || 1000) % 100;
  const canConfirmDelete = deleteConfirmText.trim().toUpperCase() === "DELETE";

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
          <View style={styles.nameRow}>
            <Text style={styles.username}>{displayName}</Text>
            {isAdmin && (
              <View style={styles.adminPill}>
                <Ionicons name="shield-checkmark" size={11} color={colors.bgDark} />
                <Text style={styles.adminPillText}>ADMIN</Text>
              </View>
            )}
          </View>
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

        {/* Admin Telemetry Shortcut (Admins Only) */}
        {isAdmin && (
          <Pressable
            style={({ pressed }) => [styles.adminCard, pressed && { opacity: 0.85 }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              router.push("/(app)/admin");
            }}
          >
            <View style={styles.adminIconWrap}>
              <Ionicons name="analytics" size={22} color={colors.primary} />
            </View>
            <View style={styles.adminCardText}>
              <Text style={styles.adminCardTitle}>Admin Telemetry Dashboard</Text>
              <Text style={styles.adminCardSub}>
                Live online visitors, signups, top clubs & event stream
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.primary} />
          </Pressable>
        )}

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

                <View style={styles.dangerSection}>
                  <Text style={styles.dangerLabel}>DANGER ZONE</Text>
                  <Pressable style={styles.deleteBtn} onPress={openDeleteConfirmation}>
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    <Text style={styles.deleteText}>Delete Account Permanently</Text>
                  </Pressable>
                </View>
              </View>
            </>
          )
        )}

        {/* Legal Links (App Store / Google Play compliance) */}
        <View style={styles.legalRow}>
          <Pressable onPress={() => Linking.openURL(`${API_BASE_URL}/privacy`).catch(() => {})}>
            <Text style={styles.legalLink}>Privacy Policy</Text>
          </Pressable>
          <Text style={styles.legalSep}>·</Text>
          <Pressable onPress={() => Linking.openURL(`${API_BASE_URL}/terms`).catch(() => {})}>
            <Text style={styles.legalLink}>Terms of Service</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Safe 2-Step Account Deletion Confirmation Modal */}
      <Modal
        visible={showDeleteModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setShowDeleteModal(false);
        }}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalIconWrap}>
              <Ionicons name="warning" size={28} color={colors.danger} />
            </View>
            <Text style={styles.modalTitle}>Delete Account Forever?</Text>
            <Text style={styles.modalDesc}>
              This permanently erases your account ({displayName}), MMR rating, XP, high
              scores, and Daily Challenge archive. This action cannot be undone.
            </Text>

            <Text style={styles.modalPrompt}>
              Type <Text style={{ color: colors.danger, fontWeight: "900" }}>DELETE</Text>{" "}
              below to confirm:
            </Text>
            <TextInput
              style={styles.modalInput}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              placeholder="DELETE"
              placeholderTextColor={colors.textDim}
              autoCapitalize="characters"
              autoCorrect={false}
            />

            <View style={styles.modalBtnRow}>
              <Pressable
                style={styles.modalCancelBtn}
                disabled={deleting}
                onPress={() => setShowDeleteModal(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.modalConfirmBtn,
                  (!canConfirmDelete || deleting) && { opacity: 0.4 },
                ]}
                disabled={!canConfirmDelete || deleting}
                onPress={confirmDeleteAccount}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text style={styles.modalConfirmText}>Delete Forever</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  username: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.text,
  },
  adminPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  adminPillText: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.8,
    color: colors.bgDark,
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
  adminCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.cardElevated,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    borderColor: colors.borderBright,
    padding: spacing.md,
  },
  adminIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  adminCardText: {
    flex: 1,
    gap: 2,
  },
  adminCardTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: colors.text,
  },
  adminCardSub: {
    fontSize: 11,
    color: colors.textMuted,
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
    gap: spacing.lg,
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
  dangerSection: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  dangerLabel: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    color: colors.danger,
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.78)",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: "rgba(244, 63, 94, 0.4)",
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalIconWrap: {
    width: 52,
    height: 52,
    borderRadius: radii.full,
    backgroundColor: colors.dangerSoft,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
    textAlign: "center",
  },
  modalDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
    textAlign: "center",
  },
  modalPrompt: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
  },
  modalInput: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  modalBtnRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: 4,
  },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: "center",
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.textMuted,
  },
  modalConfirmBtn: {
    flex: 1,
    backgroundColor: colors.danger,
    borderRadius: radii.md,
    paddingVertical: 12,
    alignItems: "center",
  },
  modalConfirmText: {
    fontSize: 13,
    fontWeight: "900",
    color: colors.white,
  },
  legalRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  legalLink: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
    textDecorationLine: "underline",
  },
  legalSep: {
    fontSize: 12,
    color: colors.textDim,
  },
});
