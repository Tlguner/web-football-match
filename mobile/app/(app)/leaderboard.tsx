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
import {
  gameApi,
  type RankedLeaderboardRow,
  type SingleplayerLeaderboardRow,
} from "../../src/api/gameApi";
import { AdBanner } from "../../src/components/AdBanner";
import { GameTopBar } from "../../src/components/GameUI";
import { useAuth } from "../../src/context/AuthContext";
import { colors, radii, spacing } from "../../src/theme/theme";

type BoardTab = "ranked" | "singleplayer";

function getRankAccent(idx: number): string {
  if (idx === 0) return colors.secondary; // Gold
  if (idx === 1) return "#cbd5e1"; // Silver
  if (idx === 2) return "#f97316"; // Bronze
  return colors.textDim;
}

export default function LeaderboardScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const [tab, setTab] = useState<BoardTab>("ranked");
  const [rankedRows, setRankedRows] = useState<RankedLeaderboardRow[]>([]);
  const [spRows, setSpRows] = useState<SingleplayerLeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBoard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [ranked, sp] = await Promise.all([
        gameApi.getRankedLeaderboard(),
        gameApi.getSingleplayerLeaderboard(),
      ]);
      setRankedRows(ranked);
      setSpRows(sp);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load leaderboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadBoard(false);
  }, [loadBoard]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadBoard(true)}
            tintColor={colors.secondary}
          />
        }
      >
        <GameTopBar
          title="LEADERBOARD"
          subtitle="GLOBAL TOP 10"
          onBack={() => router.back()}
        />

        {/* Tab Switcher */}
        <View style={styles.tabBar}>
          <Pressable
            style={[styles.tabBtn, tab === "ranked" && styles.tabBtnActive]}
            onPress={() => setTab("ranked")}
          >
            <Ionicons
              name="trophy-outline"
              size={15}
              color={tab === "ranked" ? colors.bgDark : colors.textMuted}
            />
            <Text style={[styles.tabText, tab === "ranked" && styles.tabTextActive]}>
              Ranked MMR
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, tab === "singleplayer" && styles.tabBtnActive]}
            onPress={() => setTab("singleplayer")}
          >
            <Ionicons
              name="flash-outline"
              size={15}
              color={tab === "singleplayer" ? colors.bgDark : colors.textMuted}
            />
            <Text
              style={[
                styles.tabText,
                tab === "singleplayer" && styles.tabTextActive,
              ]}
            >
              Singleplayer Best
            </Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={colors.secondary} />
            <Text style={styles.loaderText}>Loading rankings...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={() => loadBoard(false)}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
        ) : tab === "ranked" ? (
          <View style={styles.list}>
            {rankedRows.map((row, idx) => {
              const isSelf =
                user && row.username.toLowerCase() === user.username.toLowerCase();
              const rankColor = getRankAccent(idx);
              return (
                <View
                  key={`${row.username}-${idx}`}
                  style={[styles.rowCard, isSelf && styles.rowCardSelf]}
                >
                  <View style={[styles.rankBadge, { borderColor: rankColor }]}>
                    <Text style={[styles.rankNum, { color: rankColor }]}>
                      #{idx + 1}
                    </Text>
                  </View>
                  <View style={styles.rowCenter}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {row.username} {isSelf ? "(You)" : ""}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {row.league || "Bronze V"} · {row.wins || 0}W / {row.losses || 0}L
                    </Text>
                  </View>
                  <View style={styles.rowScoreCol}>
                    <Text style={styles.rowScore}>{row.mmr}</Text>
                    <Text style={styles.rowScoreUnit}>MMR</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.list}>
            {spRows.map((row, idx) => {
              const isSelf =
                user && row.username.toLowerCase() === user.username.toLowerCase();
              const rankColor = getRankAccent(idx);
              return (
                <View
                  key={`${row.username}-${idx}`}
                  style={[styles.rowCard, isSelf && styles.rowCardSelf]}
                >
                  <View style={[styles.rankBadge, { borderColor: rankColor }]}>
                    <Text style={[styles.rankNum, { color: rankColor }]}>
                      #{idx + 1}
                    </Text>
                  </View>
                  <View style={styles.rowCenter}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {row.username} {isSelf ? "(You)" : ""}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {row.wins || 0}W / {row.losses || 0}L Online
                    </Text>
                  </View>
                  <View style={styles.rowScoreCol}>
                    <Text style={[styles.rowScore, { color: colors.primary }]}>
                      {row.singleplayer_highscore || 0}
                    </Text>
                    <Text style={styles.rowScoreUnit}>STREAK</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <AdBanner />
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
  errorCard: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    alignItems: "center",
    gap: spacing.md,
  },
  errorText: {
    fontSize: 13,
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
  list: {
    gap: spacing.sm,
  },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  rowCardSelf: {
    borderColor: colors.borderBright,
    backgroundColor: colors.cardElevated,
  },
  rankBadge: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.bgDark,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  rankNum: {
    fontSize: 13,
    fontWeight: "900",
  },
  rowCenter: {
    flex: 1,
  },
  rowName: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
  },
  rowMeta: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textMuted,
    marginTop: 2,
  },
  rowScoreCol: {
    alignItems: "flex-end",
  },
  rowScore: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.secondary,
  },
  rowScoreUnit: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: colors.textDim,
  },
});
