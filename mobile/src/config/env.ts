import Constants from "expo-constants";

/**
 * Resolves the backend API base URL.
 * Priority:
 *  1. EXPO_PUBLIC_API_URL from mobile/.env or EAS build profile
 *  2. Auto-detected LAN host from Expo Go dev server (super handy when testing on iPhone SE 2!)
 *  3. Localhost fallback
 */
function resolveApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  // In Expo Go dev mode, hostUri looks like "192.168.1.42:8081" — reuse that LAN IP on port 3000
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
