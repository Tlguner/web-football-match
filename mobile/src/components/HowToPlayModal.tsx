import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { colors, radii, spacing } from "../theme/theme";

const ONBOARDING_KEY = "crossteam_clash_seen_howto_v1";

export async function hasSeenHowToPlay(): Promise<boolean> {
  if (Platform.OS === "web") return true;
  try {
    return (await SecureStore.getItemAsync(ONBOARDING_KEY)) === "1";
  } catch {
    return true;
  }
}

export async function markHowToPlaySeen(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await SecureStore.setItemAsync(ONBOARDING_KEY, "1");
  } catch {
    // Ignore storage error
  }
}

const MODES: {
  title: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
}[] = [
  {
    title: "Singleplayer",
    desc: "Pick the footballer who played for both shown clubs within 15s. 3 lives — earn +1 life every 5 streak!",
    icon: "flash",
    color: colors.primary,
    bg: colors.primarySoft,
  },
  {
    title: "Daily Challenge & Archive",
    desc: "One worldwide matchup every day (30s, 1 shot). Browse past dates in the synced Archive Calendar.",
    icon: "calendar",
    color: colors.secondary,
    bg: colors.secondarySoft,
  },
  {
    title: "Career Puzzle",
    desc: "Study a famous player's chronological transfer history and guess the missing '?' club in 30s.",
    icon: "git-branch",
    color: colors.purple,
    bg: colors.purpleSoft,
  },
  {
    title: "1v1 Live Multiplayer",
    desc: "Each player secretly locks in 1 club — then race to type a shared footballer first! Climb Ranked MMR or host Custom Rooms.",
    icon: "trophy",
    color: colors.info,
    bg: colors.infoSoft,
  },
];

export function HowToPlayModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.badge}>
                <Ionicons name="football" size={18} color={colors.primary} />
              </View>
              <View>
                <Text style={styles.title}>How to Play</Text>
                <Text style={styles.subtitle}>578,000+ Real Player-Club Connections</Text>
              </View>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={18} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={{ gap: spacing.sm }}
            showsVerticalScrollIndicator={false}
          >
            {MODES.map((m) => (
              <View key={m.title} style={styles.item}>
                <View style={[styles.itemIcon, { backgroundColor: m.bg }]}>
                  <Ionicons name={m.icon} size={20} color={m.color} />
                </View>
                <View style={styles.itemText}>
                  <Text style={styles.itemTitle}>{m.title}</Text>
                  <Text style={styles.itemDesc}>{m.desc}</Text>
                </View>
              </View>
            ))}
          </ScrollView>

          <Pressable style={styles.ctaBtn} onPress={onClose}>
            <Text style={styles.ctaText}>Let's Play!</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.8)",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderBright,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: "82%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flex: 1,
  },
  badge: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
  },
  subtitle: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textMuted,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.bgDark,
    alignItems: "center",
    justifyContent: "center",
  },
  list: {
    flexGrow: 0,
  },
  item: {
    flexDirection: "row",
    gap: spacing.md,
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  itemText: {
    flex: 1,
    gap: 2,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
  },
  itemDesc: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  ctaBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    alignItems: "center",
  },
  ctaText: {
    fontSize: 14,
    fontWeight: "900",
    color: colors.bgDark,
  },
});
