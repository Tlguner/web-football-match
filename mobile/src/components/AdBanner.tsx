import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { getBannerUnitId, loadAdsModule } from "../services/ads";
import { spacing } from "../theme/theme";

/**
 * Adaptive AdMob Banner that cleanly renders nothing inside Expo Go or on load error
 * so layouts never show broken boxes during local testing.
 */
export function AdBanner() {
  const [failed, setFailed] = useState(false);

  const mod = loadAdsModule();
  const unitId = getBannerUnitId();

  if (!mod || !unitId || failed) {
    return null;
  }

  const { BannerAd, BannerAdSize } = mod;

  return (
    <View style={styles.container}>
      <BannerAd
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        onAdFailedToLoad={() => setFailed(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.sm,
    width: "100%",
  },
});
