import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { gameApi, type AdminAnalyticsResponse } from "../../src/api/gameApi";
import { GameTopBar } from "../../src/components/GameUI";
import { useAuth } from "../../src/context/AuthContext";
import { colors, radii, spacing } from "../../src/theme/theme";

export default function AdminTelemetryScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const [stats, setStats] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await gameApi.getAdminAnalytics();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin telemetry.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (Number(user?.is_admin) !== 1) {
      setLoading(false);
      setError("Access denied: Admins only.");
      return;
    }
    loadStats(false);
  }, [loadStats, user?.is_admin]);

  const maxDaily = stats
    ? Math.max(1, ...stats.dailyVisits.map((d) => Number(d.count) || 0))
    : 1;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadStats(true)}
            tintColor={colors.primary}
          />
        }
      >
        <GameTopBar
          title="ADMIN TELEMETRY"
          subtitle="LIVE ARENA ANALYTICS"
          onBack={() => router.back()}
          right={
            <View style={styles.livePill}>
              <Ionicons name="pulse" size={13} color={colors.primary} />
              <Text style={styles.livePillText}>ADMIN</Text>
            </View>
          }
        />

        {loading ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loaderText}>Loading arena telemetry...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <Ionicons name="lock-closed" size={24} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={() => loadStats(false)}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          stats && (
            <>
              {/* Live Traffic Metrics */}
              <Text style={styles.sectionTitle}>LIVE TRAFFIC & GAMEPLAY</Text>
              <View style={styles.grid}>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>ACTIVE ONLINE</Text>
                  <Text style={[styles.metricVal, { color: colors.primary }]}>
                    {Number(stats.summary.activeVisitors).toLocaleString()}
                  </Text>
                  <Text style={styles.metricSub}>Connected sockets</Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>UNIQUE SESSIONS</Text>
                  <Text style={styles.metricVal}>
                    {Number(stats.summary.uniqueVisitors).toLocaleString()}
                  </Text>
                  <Text style={styles.metricSub}>Total tracked</Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>PAGE VISITS</Text>
                  <Text style={styles.metricVal}>
                    {Number(stats.summary.totalVisits).toLocaleString()}
                  </Text>
                  <Text style={styles.metricSub}>Logged views</Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>GAMES PLAYED</Text>
                  <Text style={[styles.metricVal, { color: colors.secondary }]}>
                    {(
                      Number(stats.summary.singleplayerGames) +
                      Number(stats.summary.multiplayerGames)
                    ).toLocaleString()}
                  </Text>
                  <Text style={styles.metricSub}>
                    {stats.summary.singleplayerGames} SP · {stats.summary.multiplayerGames} MP
                  </Text>
                </View>
                <View style={[styles.metricCard, { width: "100%" }]}>
                  <View style={styles.accuracyRow}>
                    <View>
                      <Text style={styles.metricLabel}>GUESS ACCURACY</Text>
                      <Text style={[styles.metricVal, { color: colors.info }]}>
                        {stats.summary.correctRatio}%
                      </Text>
                    </View>
                    <Text style={styles.metricSub}>
                      {Number(stats.summary.correctGuesses).toLocaleString()} /{" "}
                      {Number(stats.summary.totalGuesses).toLocaleString()} correct
                    </Text>
                  </View>
                </View>
              </View>

              {/* Registrations */}
              <Text style={styles.sectionTitle}>USER REGISTRATIONS</Text>
              <View style={styles.regRow}>
                <View style={styles.regBox}>
                  <Text style={styles.regLabel}>TOTAL</Text>
                  <Text style={[styles.regVal, { color: colors.primary }]}>
                    {stats.summary.totalRegistered}
                  </Text>
                </View>
                <View style={styles.regBox}>
                  <Text style={styles.regLabel}>24H</Text>
                  <Text style={styles.regVal}>+{stats.summary.registrationsLastDay}</Text>
                </View>
                <View style={styles.regBox}>
                  <Text style={styles.regLabel}>7D</Text>
                  <Text style={styles.regVal}>+{stats.summary.registrationsLastWeek}</Text>
                </View>
                <View style={styles.regBox}>
                  <Text style={styles.regLabel}>30D</Text>
                  <Text style={styles.regVal}>+{stats.summary.registrationsLastMonth}</Text>
                </View>
              </View>

              {/* Daily Visits Mini Bar Chart */}
              {stats.dailyVisits.length > 0 && (
                <View style={styles.panel}>
                  <Text style={styles.panelTitle}>DAILY VISITS (LAST 7 DAYS)</Text>
                  <View style={styles.chartRow}>
                    {stats.dailyVisits.map((d) => {
                      const count = Number(d.count) || 0;
                      const heightPct = Math.max(8, Math.round((count / maxDaily) * 100));
                      return (
                        <View key={d.date} style={styles.barCol}>
                          <Text style={styles.barCount}>{count}</Text>
                          <View style={styles.barTrack}>
                            <View style={[styles.barFill, { height: `${heightPct}%` }]} />
                          </View>
                          <Text style={styles.barDate}>{d.date.slice(5)}</Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Top Players & Top Clubs */}
              {stats.topPlayers.length > 0 && (
                <View style={styles.panel}>
                  <Text style={styles.panelTitle}>TOP GUESSED PLAYERS</Text>
                  {stats.topPlayers.map((p, i) => (
                    <View key={p.name} style={styles.rankRow}>
                      <Text style={styles.rankIndex}>#{i + 1}</Text>
                      <Text style={styles.rankName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.rankCount}>{p.count}</Text>
                    </View>
                  ))}
                </View>
              )}

              {stats.topClubs.length > 0 && (
                <View style={styles.panel}>
                  <Text style={styles.panelTitle}>TOP SEARCHED CLUBS</Text>
                  {stats.topClubs.map((c, i) => (
                    <View key={c.name} style={styles.rankRow}>
                      <Text style={styles.rankIndex}>#{i + 1}</Text>
                      <Text style={styles.rankName} numberOfLines={1}>
                        {c.name}
                      </Text>
                      <Text style={[styles.rankCount, { color: colors.secondary }]}>
                        {c.count}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Recent Activity Stream */}
              {stats.recentEvents.length > 0 && (
                <View style={styles.panel}>
                  <Text style={styles.panelTitle}>RECENT EVENTS</Text>
                  {stats.recentEvents.slice(0, 12).map((ev, i) => (
                    <View key={`${ev.created_at}-${i}`} style={styles.eventRow}>
                      <View style={styles.eventBadge}>
                        <Text style={styles.eventBadgeText}>{ev.event_type}</Text>
                      </View>
                      <Text style={styles.eventUser} numberOfLines={1}>
                        {ev.username}
                      </Text>
                      <Text style={styles.eventTime}>
                        {new Date(ev.created_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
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
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderBright,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  livePillText: {
    fontSize: 10,
    fontWeight: "900",
    color: colors.primary,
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
    borderColor: "rgba(244, 63, 94, 0.35)",
    padding: spacing.lg,
    alignItems: "center",
    gap: spacing.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.danger,
    textAlign: "center",
  },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: "900",
    color: colors.bgDark,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    color: colors.textMuted,
    marginBottom: -spacing.xs,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  metricCard: {
    width: "48.5%",
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 2,
  },
  metricLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.textDim,
  },
  metricVal: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.text,
  },
  metricSub: {
    fontSize: 10,
    fontWeight: "600",
    color: colors.textMuted,
  },
  accuracyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  regRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  regBox: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    alignItems: "center",
  },
  regLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: colors.textDim,
  },
  regVal: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.text,
    marginTop: 2,
  },
  panel: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  panelTitle: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.3,
    color: colors.textMuted,
  },
  chartRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: 110,
    gap: 6,
    paddingTop: 8,
  },
  barCol: {
    flex: 1,
    alignItems: "center",
    gap: 4,
    height: "100%",
  },
  barCount: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.textMuted,
  },
  barTrack: {
    flex: 1,
    width: "70%",
    backgroundColor: colors.bgDark,
    borderRadius: radii.sm,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  barFill: {
    width: "100%",
    backgroundColor: colors.primary,
    borderRadius: radii.sm,
  },
  barDate: {
    fontSize: 9,
    fontWeight: "700",
    color: colors.textDim,
  },
  rankRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rankIndex: {
    fontSize: 11,
    fontWeight: "900",
    color: colors.textDim,
    width: 24,
  },
  rankName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
  },
  rankCount: {
    fontSize: 13,
    fontWeight: "900",
    color: colors.primary,
  },
  eventRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  eventBadge: {
    backgroundColor: colors.bgDark,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  eventBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: colors.info,
  },
  eventUser: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
  },
  eventTime: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.textDim,
  },
});
