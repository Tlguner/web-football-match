import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { authApi } from "../../src/api/authApi";
import { ApiClientError } from "../../src/api/client";
import { API_BASE_URL } from "../../src/config/env";
import { useAuth } from "../../src/context/AuthContext";
import {
  isNativeSocialAuthAvailable,
  signInWithAppleNative,
  signInWithGoogleNative,
} from "../../src/services/socialAuth";
import { colors, radii, spacing } from "../../src/theme/theme";

type AuthTab = "login" | "register" | "verify_otp" | "forgot" | "reset" | "guest";

const GUEST_PREFIXES = [
  "Striker",
  "Maestro",
  "Captain",
  "Winger",
  "Keeper",
  "Playmaker",
  "Legend",
  "Sniper",
];

function generateGuestName(): string {
  const prefix = GUEST_PREFIXES[Math.floor(Math.random() * GUEST_PREFIXES.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}_${num}`;
}

export default function AuthScreen() {
  const { login, loginWithGoogle, loginWithApple, loginAsGuest } = useAuth();
  const nativeSocialReady = isNativeSocialAuthAvailable();

  const [tab, setTab] = useState<AuthTab>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [guestName, setGuestName] = useState(() => generateGuestName());

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [otpCountdown, setOtpCountdown] = useState(120);

  // Countdown for 2-minute OTP validity
  useEffect(() => {
    if (tab !== "verify_otp") return;
    setOtpCountdown(120);
    const id = setInterval(() => {
      setOtpCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [tab]);

  const clearAlerts = () => {
    setError(null);
    setInfo(null);
  };

  const switchTab = (next: AuthTab) => {
    clearAlerts();
    if (next === "guest") {
      setGuestName(generateGuestName());
    }
    setTab(next);
  };

  const handleLogin = async () => {
    clearAlerts();
    if (!username.trim() || !password.trim()) {
      setError("Please enter your username/email and password.");
      return;
    }

    setBusy(true);
    try {
      await login(username.trim(), password.trim());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      if (err instanceof ApiClientError && err.payload?.requireOtp) {
        if (err.payload.username) setUsername(err.payload.username);
        setInfo(err.message);
        setTab("verify_otp");
      } else {
        setError(err instanceof Error ? err.message : "Login failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async () => {
    clearAlerts();
    if (username.trim().length < 3) {
      setError("Username must be at least 3 characters.");
      return;
    }
    if (!password.trim()) {
      setError("Password is required.");
      return;
    }

    setBusy(true);
    try {
      const res = await authApi.register(
        username.trim(),
        password.trim(),
        email.trim() || undefined
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (res.requireOtp) {
        setInfo(res.message);
        setTab("verify_otp");
      } else {
        setInfo(res.message);
        setTab("login");
      }
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    clearAlerts();
    if (otp.trim().length !== 6) {
      setError("Enter the 6-digit verification code.");
      return;
    }

    setBusy(true);
    try {
      const res = await authApi.verifyOtp(username.trim(), otp.trim());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setOtp("");
      setInfo(res.message);
      setTab("login");
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    clearAlerts();
    setBusy(true);
    try {
      const res = await authApi.resendOtp(username.trim());
      setOtpCountdown(120);
      setInfo(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend OTP.");
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    clearAlerts();
    if (!email.trim()) {
      setError("Enter your registered email address.");
      return;
    }

    setBusy(true);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setInfo(res.message);
      setTab("reset");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset request failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async () => {
    clearAlerts();
    if (resetToken.trim().length !== 6 || !password.trim()) {
      setError("Enter the 6-digit reset OTP code and a new password.");
      return;
    }

    setBusy(true);
    try {
      const res = await authApi.resetPassword(resetToken.trim(), password.trim());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setResetToken("");
      setPassword("");
      setInfo(res.message);
      setTab("login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  };

  const handleGuestJoin = async () => {
    clearAlerts();
    if (!guestName.trim()) {
      setError("Choose a guest nickname.");
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await loginAsGuest(guestName.trim());
  };

  const handleAppleLogin = async () => {
    clearAlerts();
    setBusy(true);
    try {
      const { identityToken, fullName } = await signInWithAppleNative();
      await loginWithApple(identityToken, fullName);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "ERR_REQUEST_CANCELED") return;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(err instanceof Error ? err.message : "Apple Sign-In failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    clearAlerts();
    setBusy(true);
    try {
      const idToken = await signInWithGoogleNative();
      await loginWithGoogle(idToken);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "SIGN_IN_CANCELLED") return;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(err instanceof Error ? err.message : "Google Sign-In failed.");
    } finally {
      setBusy(false);
    }
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Brand Header */}
          <View style={styles.header}>
            <Image
              source={require("../../assets/icon.png")}
              style={styles.logoImage}
            />
            <Text style={styles.title}>
              CROSSTEAM <Text style={styles.titleGold}>CLASH</Text>
            </Text>
            <Text style={styles.subtitle}>FOOTBALL GRID ARENA</Text>
          </View>

          {/* Main Card */}
          <View style={styles.card}>
            {/* Primary Tabs for Login / Register */}
            {(tab === "login" || tab === "register") && (
              <View style={styles.tabBar}>
                <Pressable
                  style={[styles.tabBtn, tab === "login" && styles.tabBtnActive]}
                  onPress={() => switchTab("login")}
                >
                  <Text style={[styles.tabText, tab === "login" && styles.tabTextActive]}>
                    LOG IN
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.tabBtn, tab === "register" && styles.tabBtnActive]}
                  onPress={() => switchTab("register")}
                >
                  <Text style={[styles.tabText, tab === "register" && styles.tabTextActive]}>
                    REGISTER
                  </Text>
                </Pressable>
              </View>
            )}

            {/* Alerts */}
            {error && (
              <View style={styles.alertError}>
                <Ionicons name="alert-circle" size={16} color={colors.danger} />
                <Text style={styles.alertErrorText}>{error}</Text>
              </View>
            )}
            {info && (
              <View style={styles.alertInfo}>
                <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                <Text style={styles.alertInfoText}>{info}</Text>
              </View>
            )}

            {/* LOGIN FORM */}
            {tab === "login" && (
              <View style={styles.form}>
                <Text style={styles.label}>USERNAME OR EMAIL</Text>
                <TextInput
                  style={styles.input}
                  value={username}
                  onChangeText={setUsername}
                  placeholder="Enter username or email"
                  placeholderTextColor={colors.textDim}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                  returnKeyType="next"
                />

                <Text style={styles.label}>PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter password"
                  placeholderTextColor={colors.textDim}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!busy}
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                />

                <Pressable
                  style={styles.inlineLink}
                  onPress={() => switchTab("forgot")}
                  disabled={busy}
                >
                  <Text style={styles.inlineLinkText}>Forgot password?</Text>
                </Pressable>

                <Pressable
                  style={[styles.primaryBtn, busy && styles.btnDisabled]}
                  onPress={handleLogin}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.bgDark} />
                  ) : (
                    <Text style={styles.primaryBtnText}>LOG IN</Text>
                  )}
                </Pressable>
              </View>
            )}

            {/* REGISTER FORM */}
            {tab === "register" && (
              <View style={styles.form}>
                <Text style={styles.label}>USERNAME</Text>
                <TextInput
                  style={styles.input}
                  value={username}
                  onChangeText={setUsername}
                  placeholder="Min. 3 characters"
                  placeholderTextColor={colors.textDim}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                />

                <Text style={styles.label}>EMAIL (OPTIONAL — FOR RECOVERY)</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textDim}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                />

                <Text style={styles.label}>PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="6+ chars, A-Z, 0-9 & symbol (!@#)"
                  placeholderTextColor={colors.textDim}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!busy}
                  onSubmitEditing={handleRegister}
                />

                <Pressable
                  style={[styles.primaryBtn, busy && styles.btnDisabled]}
                  onPress={handleRegister}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.bgDark} />
                  ) : (
                    <Text style={styles.primaryBtnText}>CREATE ACCOUNT</Text>
                  )}
                </Pressable>
              </View>
            )}

            {/* VERIFY OTP FORM */}
            {tab === "verify_otp" && (
              <View style={styles.form}>
                <Text style={styles.sectionTitle}>Verify Your Email</Text>
                <Text style={styles.helperText}>
                  Enter the 6-digit code sent to your email for{" "}
                  <Text style={styles.bold}>{username}</Text>.
                </Text>

                <TextInput
                  style={[styles.input, styles.otpInput]}
                  value={otp}
                  onChangeText={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  placeholderTextColor={colors.textDim}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!busy}
                />

                <View style={styles.rowBetween}>
                  <Text style={styles.helperText}>
                    Expires in:{" "}
                    <Text style={{ color: otpCountdown <= 30 ? colors.danger : colors.primary, fontWeight: "700" }}>
                      {formatCountdown(otpCountdown)}
                    </Text>
                  </Text>
                  <Pressable onPress={handleResendOtp} disabled={busy}>
                    <Text style={styles.inlineLinkText}>Resend Code</Text>
                  </Pressable>
                </View>

                <Pressable
                  style={[styles.primaryBtn, (busy || otp.length !== 6) && styles.btnDisabled]}
                  onPress={handleVerifyOtp}
                  disabled={busy || otp.length !== 6}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.bgDark} />
                  ) : (
                    <Text style={styles.primaryBtnText}>VERIFY ACCOUNT</Text>
                  )}
                </Pressable>

                <Pressable style={styles.backLink} onPress={() => switchTab("login")}>
                  <Text style={styles.backLinkText}>← Back to Log In</Text>
                </Pressable>
              </View>
            )}

            {/* FORGOT PASSWORD FORM */}
            {tab === "forgot" && (
              <View style={styles.form}>
                <Text style={styles.sectionTitle}>Reset Password</Text>
                <Text style={styles.helperText}>
                  Enter the email address linked to your account to receive a 6-digit reset OTP.
                </Text>

                <Text style={styles.label}>EMAIL ADDRESS</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textDim}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  editable={!busy}
                />

                <Pressable
                  style={[styles.primaryBtn, busy && styles.btnDisabled]}
                  onPress={handleForgotPassword}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.bgDark} />
                  ) : (
                    <Text style={styles.primaryBtnText}>SEND RESET CODE</Text>
                  )}
                </Pressable>

                <Pressable style={styles.backLink} onPress={() => switchTab("login")}>
                  <Text style={styles.backLinkText}>← Back to Log In</Text>
                </Pressable>
              </View>
            )}

            {/* RESET PASSWORD FORM */}
            {tab === "reset" && (
              <View style={styles.form}>
                <Text style={styles.sectionTitle}>Set New Password</Text>

                <Text style={styles.label}>6-DIGIT RESET CODE</Text>
                <TextInput
                  style={[styles.input, styles.otpInput]}
                  value={resetToken}
                  onChangeText={(v) => setResetToken(v.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  placeholderTextColor={colors.textDim}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!busy}
                />

                <Text style={styles.label}>NEW PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="6+ chars, A-Z, 0-9 & symbol (!@#)"
                  placeholderTextColor={colors.textDim}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!busy}
                />

                <Pressable
                  style={[styles.primaryBtn, busy && styles.btnDisabled]}
                  onPress={handleResetPassword}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.bgDark} />
                  ) : (
                    <Text style={styles.primaryBtnText}>UPDATE PASSWORD</Text>
                  )}
                </Pressable>

                <Pressable style={styles.backLink} onPress={() => switchTab("login")}>
                  <Text style={styles.backLinkText}>← Back to Log In</Text>
                </Pressable>
              </View>
            )}

            {/* GUEST MODE FORM */}
            {tab === "guest" && (
              <View style={styles.form}>
                <View style={styles.guestNotice}>
                  <Ionicons name="information-circle" size={18} color={colors.secondary} />
                  <Text style={styles.guestNoticeText}>
                    Play Singleplayer, Daily Challenge & Career Puzzle immediately. Create a free
                    account anytime to unlock Online 1v1 Multiplayer & Ranked MMR.
                  </Text>
                </View>

                <Text style={styles.label}>GUEST NICKNAME</Text>
                <TextInput
                  style={styles.input}
                  value={guestName}
                  onChangeText={setGuestName}
                  placeholder="Striker_99"
                  placeholderTextColor={colors.textDim}
                  maxLength={16}
                />

                <Pressable style={styles.primaryBtn} onPress={handleGuestJoin}>
                  <Text style={styles.primaryBtnText}>JOIN AS GUEST</Text>
                </Pressable>

                <Pressable style={styles.backLink} onPress={() => switchTab("login")}>
                  <Text style={styles.backLinkText}>← Back to Log In / Register</Text>
                </Pressable>
              </View>
            )}

            {/* Footer Social Auth & Guest Switcher on Login/Register */}
            {(tab === "login" || tab === "register") && (
              <>
                <View style={styles.dividerRow}>
                  <View style={styles.divider} />
                  <Text style={styles.dividerText}>OR CONTINUE WITH</Text>
                  <View style={styles.divider} />
                </View>

                <View style={styles.socialGroup}>
                  {Platform.OS === "ios" && (
                    <Pressable
                      style={[styles.appleBtn, busy && styles.btnDisabled]}
                      onPress={handleAppleLogin}
                      disabled={busy}
                    >
                      <Ionicons name="logo-apple" size={18} color="#000000" />
                      <Text style={styles.appleBtnText}>Continue with Apple</Text>
                    </Pressable>
                  )}

                  <Pressable
                    style={[styles.googleBtn, busy && styles.btnDisabled]}
                    onPress={handleGoogleLogin}
                    disabled={busy}
                  >
                    <Ionicons name="logo-google" size={17} color={colors.text} />
                    <Text style={styles.googleBtnText}>Continue with Google</Text>
                  </Pressable>

                  {!nativeSocialReady && (
                    <Text style={styles.socialHint}>
                      Apple & Google Sign-In activate in EAS / Store builds.
                    </Text>
                  )}

                  <Pressable style={styles.secondaryBtn} onPress={() => switchTab("guest")}>
                    <Ionicons name="play-circle-outline" size={18} color={colors.primary} />
                    <Text style={styles.secondaryBtnText}>PLAY AS GUEST</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>

          <View style={styles.legalRow}>
            <Pressable onPress={() => Linking.openURL(`${API_BASE_URL}/privacy`).catch(() => {})}>
              <Text style={styles.legalLink}>Privacy Policy</Text>
            </Pressable>
            <Text style={styles.legalSep}>·</Text>
            <Pressable onPress={() => Linking.openURL(`${API_BASE_URL}/terms`).catch(() => {})}>
              <Text style={styles.legalLink}>Terms of Service</Text>
            </Pressable>
          </View>

          {__DEV__ && (
            <Text style={styles.devFooter}>API: {API_BASE_URL}</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgDark,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  header: {
    alignItems: "center",
    marginBottom: spacing.lg,
  },
  logoImage: {
    width: 68,
    height: 68,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.borderBright,
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 1.4,
    color: colors.text,
  },
  titleGold: {
    color: colors.secondary,
  },
  subtitle: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2.2,
    color: colors.textMuted,
    marginTop: 2,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radii.sm,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.bgDark,
  },
  alertError: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: "rgba(244, 63, 94, 0.35)",
    borderRadius: radii.md,
    padding: spacing.md,
  },
  alertErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#fecdd3",
  },
  alertInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderBright,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  alertInfoText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#a7f3d0",
  },
  form: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
  },
  helperText: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  bold: {
    fontWeight: "800",
    color: colors.text,
  },
  label: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    color: colors.textMuted,
    marginTop: 4,
  },
  input: {
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  otpInput: {
    textAlign: "center",
    fontSize: 20,
    letterSpacing: 8,
    fontWeight: "900",
  },
  inlineLink: {
    alignSelf: "flex-end",
    paddingVertical: 2,
  },
  inlineLinkText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.sm,
  },
  primaryBtnText: {
    color: colors.bgDark,
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginVertical: 2,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.textDim,
    letterSpacing: 1,
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.borderBright,
    borderRadius: radii.md,
    paddingVertical: 13,
  },
  secondaryBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  guestNotice: {
    flexDirection: "row",
    gap: spacing.sm,
    backgroundColor: colors.secondarySoft,
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.3)",
    borderRadius: radii.md,
    padding: spacing.md,
  },
  guestNoticeText: {
    flex: 1,
    fontSize: 12,
    color: "#fde68a",
    lineHeight: 17,
    fontWeight: "600",
  },
  backLink: {
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  backLinkText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
  },
  devFooter: {
    textAlign: "center",
    marginTop: spacing.md,
    fontSize: 10,
    color: colors.textDim,
  },
  socialGroup: {
    gap: spacing.sm,
  },
  appleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#ffffff",
    borderRadius: radii.md,
    paddingVertical: 13,
  },
  appleBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#000000",
  },
  googleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.bgDark,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 13,
  },
  googleBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
  },
  socialHint: {
    fontSize: 10,
    textAlign: "center",
    color: colors.textDim,
    marginVertical: -2,
  },
  legalRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  legalLink: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
    textDecorationLine: "underline",
  },
  legalSep: {
    fontSize: 11,
    color: colors.textDim,
  },
});
