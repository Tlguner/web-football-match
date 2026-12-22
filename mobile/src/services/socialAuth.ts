import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

export function isExpoGoRuntime(): boolean {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

export function isNativeSocialAuthAvailable(): boolean {
  return Platform.OS !== "web" && !isExpoGoRuntime();
}

export interface AppleAuthResult {
  identityToken: string;
  fullName: string | null;
}

/**
 * Triggers native Sign in with Apple (iOS).
 * Gracefully throws a user-friendly message if invoked inside Expo Go where
 * the app's own Apple Bundle ID entitlements are not present.
 */
export async function signInWithAppleNative(): Promise<AppleAuthResult> {
  if (Platform.OS !== "ios") {
    throw new Error("Sign in with Apple is only available on iOS devices.");
  }
  if (isExpoGoRuntime()) {
    throw new Error(
      "Sign in with Apple requires an EAS Development or App Store build (not Expo Go). Use Username/Password or Guest mode while testing in Expo Go."
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const AppleAuth = require("expo-apple-authentication") as typeof import("expo-apple-authentication");
  const available = await AppleAuth.isAvailableAsync();
  if (!available) {
    throw new Error("Sign in with Apple is not available on this device.");
  }

  const credential = await AppleAuth.signInAsync({
    requestedScopes: [
      AppleAuth.AppleAuthenticationScope.FULL_NAME,
      AppleAuth.AppleAuthenticationScope.EMAIL,
    ],
  });

  if (!credential.identityToken) {
    throw new Error("Apple did not return an identity token.");
  }

  const parts = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean);
  return {
    identityToken: credential.identityToken,
    fullName: parts.length > 0 ? parts.join(" ") : null,
  };
}

let googleConfigured = false;

/**
 * Triggers native Google Sign-In (iOS & Android).
 * Uses lazy require() so Expo Go never crashes trying to load the native Google module.
 */
export async function signInWithGoogleNative(): Promise<string> {
  if (Platform.OS === "web" || isExpoGoRuntime()) {
    throw new Error(
      "Native Google Sign-In requires an EAS Preview/Development or Store build (not Expo Go). Use Username/Password or Guest mode while testing in Expo Go."
    );
  }

  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();

  if (!webClientId) {
    throw new Error(
      "Google Sign-In is not configured yet (missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID)."
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const GoogleModule = require("@react-native-google-signin/google-signin") as typeof import("@react-native-google-signin/google-signin");
  const { GoogleSignin } = GoogleModule;

  if (!googleConfigured) {
    GoogleSignin.configure({
      webClientId,
      ...(iosClientId ? { iosClientId } : {}),
    });
    googleConfigured = true;
  }

  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await GoogleSignin.signIn();
  const idToken =
    response && "data" in response && response.data ? response.data.idToken : null;

  if (!idToken) {
    throw new Error("Google Sign-In did not return an ID token.");
  }
  return idToken;
}
