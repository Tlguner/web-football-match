import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

type SoundName = "correct" | "wrong" | "timeout" | "streak" | "levelup";

const SOUND_PREF_KEY = "crossteam_clash_sound_enabled";

const SOUND_SOURCES: Record<SoundName, number> = {
  correct: require("../../assets/sounds/correct.wav"),
  wrong: require("../../assets/sounds/wrong.wav"),
  timeout: require("../../assets/sounds/timeout.wav"),
  streak: require("../../assets/sounds/streak.wav"),
  levelup: require("../../assets/sounds/levelup.wav"),
};

let soundEnabled = true;
let initialized = false;
const players: Partial<Record<SoundName, AudioPlayer>> = {};

export async function initSoundPreferences(): Promise<boolean> {
  if (!initialized) {
    initialized = true;
    try {
      if (Platform.OS !== "web") {
        const stored = await SecureStore.getItemAsync(SOUND_PREF_KEY);
        if (stored !== null) {
          soundEnabled = stored === "true";
        }
        await setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: "mixWithOthers",
        });
      }
    } catch {
      // Fallback to default ON
    }
  }
  return soundEnabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export async function toggleSoundEnabled(): Promise<boolean> {
  soundEnabled = !soundEnabled;
  try {
    if (Platform.OS !== "web") {
      await SecureStore.setItemAsync(SOUND_PREF_KEY, String(soundEnabled));
    }
  } catch {
    // Ignore storage error
  }
  if (soundEnabled) {
    playSound("correct");
  }
  return soundEnabled;
}

function getOrCreatePlayer(name: SoundName): AudioPlayer | null {
  try {
    if (!players[name]) {
      players[name] = createAudioPlayer(SOUND_SOURCES[name]);
    }
    return players[name] || null;
  } catch {
    return null;
  }
}

export function playSound(name: SoundName): void {
  if (!soundEnabled || Platform.OS === "web") return;
  try {
    const player = getOrCreatePlayer(name);
    if (!player) return;
    player.seekTo(0).catch(() => {});
    player.play();
  } catch {
    // Non-fatal: never interrupt gameplay on audio failure
  }
}

export const sounds = {
  correct: () => playSound("correct"),
  wrong: () => playSound("wrong"),
  timeout: () => playSound("timeout"),
  streak: () => playSound("streak"),
  levelUp: () => playSound("levelup"),
};
