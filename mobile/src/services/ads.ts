import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

type GoogleMobileAdsModule = typeof import("react-native-google-mobile-ads");

let adsInitialized = false;
let initPromise: Promise<boolean> | null = null;
let interstitialInstance: ReturnType<GoogleMobileAdsModule["InterstitialAd"]["createForAdRequest"]> | null = null;
let interstitialLoaded = false;
let gameOverCounter = 0;
let lastInterstitialShownAt = 0;

const MIN_INTERSTITIAL_INTERVAL_MS = 90 * 1000; // Never spam ads more than once per 90s
const GAME_OVERS_PER_AD = 2; // Show at most every 2 finished games

export function canRunNativeAds(): boolean {
  return (
    Platform.OS !== "web" &&
    Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
  );
}

export function loadAdsModule(): GoogleMobileAdsModule | null {
  if (!canRunNativeAds()) return null;
  try {
    // Lazy require prevents Expo Go from crashing on missing native TurboModule
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("react-native-google-mobile-ads") as GoogleMobileAdsModule;
  } catch {
    return null;
  }
}

export function getBannerUnitId(): string | null {
  const mod = loadAdsModule();
  if (!mod) return null;
  if (__DEV__) return mod.TestIds.ADAPTIVE_BANNER;
  const id =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_ADMOB_BANNER_IOS?.trim()
      : process.env.EXPO_PUBLIC_ADMOB_BANNER_ANDROID?.trim();
  return id || mod.TestIds.ADAPTIVE_BANNER;
}

function getInterstitialUnitId(mod: GoogleMobileAdsModule): string {
  if (__DEV__) return mod.TestIds.INTERSTITIAL;
  const id =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_IOS?.trim()
      : process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID?.trim();
  return id || mod.TestIds.INTERSTITIAL;
}

function getRewardedUnitId(mod: GoogleMobileAdsModule): string {
  if (__DEV__) return mod.TestIds.REWARDED;
  const id =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS?.trim()
      : process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID?.trim();
  return id || mod.TestIds.REWARDED;
}

function preloadInterstitial(mod: GoogleMobileAdsModule): void {
  try {
    const ad = mod.InterstitialAd.createForAdRequest(getInterstitialUnitId(mod), {
      requestNonPersonalizedAdsOnly: false,
    });
    interstitialInstance = ad;
    interstitialLoaded = false;

    ad.addAdEventListener(mod.AdEventType.LOADED, () => {
      interstitialLoaded = true;
    });
    ad.addAdEventListener(mod.AdEventType.CLOSED, () => {
      interstitialLoaded = false;
      preloadInterstitial(mod);
    });
    ad.addAdEventListener(mod.AdEventType.ERROR, () => {
      interstitialLoaded = false;
    });
    ad.load();
  } catch {
    interstitialLoaded = false;
  }
}

/**
 * Runs iOS ATT prompt -> Google UMP GDPR consent -> Mobile Ads SDK init.
 * Completely no-op inside Expo Go so local testing stays frictionless.
 */
export function initAdsAndConsent(): Promise<boolean> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const mod = loadAdsModule();
    if (!mod) return false;

    try {
      // 1. iOS App Tracking Transparency (ATT)
      if (Platform.OS === "ios") {
        try {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const Tracking = require("expo-tracking-transparency") as typeof import("expo-tracking-transparency");
          const current = await Tracking.getTrackingPermissionsAsync();
          if (current.status === "undetermined") {
            await Tracking.requestTrackingPermissionsAsync();
          }
        } catch {
          // Non-fatal if ATT prompt cannot be presented
        }
      }

      // 2. Google UMP (GDPR / EEA / Turkey consent)
      try {
        await mod.AdsConsent.requestInfoUpdate();
        await mod.AdsConsent.loadAndShowConsentFormIfRequired();
      } catch {
        // Non-fatal in regions without consent requirement or offline
      }

      // 3. Initialize Google Mobile Ads SDK
      await mod.default().initialize();
      adsInitialized = true;
      preloadInterstitial(mod);
      return true;
    } catch {
      return false;
    }
  })();

  return initPromise;
}

/**
 * Shows a preloaded Interstitial ad on natural game breaks (Game Over / Match Over),
 * throttled to at most once every 2 game-overs and 90 seconds.
 */
export function maybeShowInterstitial(): void {
  if (!adsInitialized) return;
  gameOverCounter += 1;

  const now = Date.now();
  if (
    gameOverCounter % GAME_OVERS_PER_AD !== 0 ||
    now - lastInterstitialShownAt < MIN_INTERSTITIAL_INTERVAL_MS
  ) {
    return;
  }

  if (interstitialInstance && interstitialLoaded) {
    try {
      lastInterstitialShownAt = now;
      interstitialInstance.show();
    } catch {
      // Never block gameplay on ad presentation failure
    }
  }
}

/**
 * Loads and displays an optional Rewarded video ad.
 * Resolves true only if the user finished watching and earned the reward.
 */
export function showRewardedAd(): Promise<boolean> {
  const mod = loadAdsModule();
  if (!mod || !adsInitialized) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    try {
      const rewarded = mod.RewardedAd.createForAdRequest(getRewardedUnitId(mod));
      let earned = false;
      let settled = false;
      const done = (val: boolean) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      const unsubLoaded = rewarded.addAdEventListener(mod.RewardedAdEventType.LOADED, () => {
        rewarded.show().catch(() => done(false));
      });
      const unsubEarned = rewarded.addAdEventListener(mod.RewardedAdEventType.EARNED_REWARD, () => {
        earned = true;
      });
      const unsubClosed = rewarded.addAdEventListener(mod.AdEventType.CLOSED, () => {
        unsubLoaded();
        unsubEarned();
        unsubClosed();
        unsubError();
        done(earned);
      });
      const unsubError = rewarded.addAdEventListener(mod.AdEventType.ERROR, () => {
        unsubLoaded();
        unsubEarned();
        unsubClosed();
        unsubError();
        done(false);
      });

      rewarded.load();
    } catch {
      resolve(false);
    }
  });
}
