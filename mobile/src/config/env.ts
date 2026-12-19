import Constants from "expo-constants";

/**
 * Resolves the backend API base URL.
 * - Production (!__DEV__): Strictly requires an https:// EXPO_PUBLIC_API_URL (fail-fast).
 * - Development (__DEV__): Uses EXPO_PUBLIC_API_URL if set, otherwise auto-detects
 *   the Expo Go LAN host IP on port 3000 so physical devices (iPhone/Android) connect automatically.
 */
function resolveApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();

  if (!__DEV__) {
    if (!configured) {
      throw new Error(
        "FATAL: EXPO_PUBLIC_API_URL must be configured for production builds."
      );
    }
    if (!configured.startsWith("https://")) {
      throw new Error(
        "FATAL: EXPO_PUBLIC_API_URL must use https:// in production builds."
      );
    }
    return configured.replace(/\/+$/, "");
  }

  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  // Dev-only: reuse Expo Go's LAN IP (e.g. "192.168.1.42:8081" -> "http://192.168.1.42:3000")
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;

  if (typeof hostUri === "string" && hostUri.includes(":")) {
    const lanHost = hostUri.split(":")[0];
    if (lanHost && lanHost !== "127.0.0.1" && lanHost !== "localhost") {
      return `http://${lanHost}:3000`;
    }
  }

  return "http://localhost:3000";
}

export const API_BASE_URL = resolveApiBaseUrl();
