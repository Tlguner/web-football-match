import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const TOKEN_KEY = "crossteam_clash_jwt_token";
const GUEST_NAME_KEY = "crossteam_clash_guest_name";

// expo-secure-store uses iOS Keychain / Android Keystore (encrypted at rest).
// Web preview fallback keeps `expo start --web` functional without crashing.
export async function getAuthToken(): Promise<string | null> {
  if (Platform.OS === "web") {
    return null;
  }
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function saveAuthToken(token: string): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
  });
}

export async function clearAuthToken(): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Ignore if already absent
  }
}

export async function getSavedGuestName(): Promise<string | null> {
  if (Platform.OS === "web") {
    return null;
  }
  try {
    return await SecureStore.getItemAsync(GUEST_NAME_KEY);
  } catch {
    return null;
  }
}

export async function saveGuestName(name: string): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  await SecureStore.setItemAsync(GUEST_NAME_KEY, name);
}

export async function clearGuestName(): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  try {
    await SecureStore.deleteItemAsync(GUEST_NAME_KEY);
  } catch {
    // Ignore
  }
}
