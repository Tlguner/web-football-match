import React, { useState, useEffect, useRef } from "react";
import {
  Shield,
  Lock,
  User,
  UserPlus,
  LogIn,
  PlayCircle,
  Sparkles,
  AlertCircle,
  Mail,
  Key,
  ArrowLeft,
  Check,
  X,
} from "lucide-react";
import SportSelector from "../components/SportSelector";
import {
  getActiveSportConfig,
  withSport,
  GUEST_PREFILL_STORAGE_KEY,
} from "../config/sport";

export default function AuthScreen({ onAuthSuccess, onGuestLogin }) {
  const sportCfg = getActiveSportConfig();
  const [initialGuestPrefill] = useState(() => {
    try {
      const prefill = sessionStorage.getItem(GUEST_PREFILL_STORAGE_KEY);
      if (prefill) {
        sessionStorage.removeItem(GUEST_PREFILL_STORAGE_KEY);
        return prefill;
      }
    } catch {
      // Ignore storage access errors
    }
    return "";
  });
  const [activeTab, setActiveTab] = useState("login"); // "login", "register", "forgot", "reset", "verify_otp"
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [guestName, setGuestName] = useState(initialGuestPrefill);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileFailed, setTurnstileFailed] = useState(false);
  const isVerifyingGuest = Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY) && !turnstileToken;
  const [isGuestMode, setIsGuestMode] = useState(Boolean(initialGuestPrefill));
  const [googleClientId, setGoogleClientId] = useState("");
  const [otp, setOtp] = useState("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(120);
  const [isOtpExpired, setIsOtpExpired] = useState(false);

  // Auto-render Turnstile widget for guest login flow (with progressive fallback)
  useEffect(() => {
    let interval;
    let slowTimer;
    const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

    if (isGuestMode && siteKey) {
      const renderWidget = () => {
        if (window.turnstile) {
          const container = document.getElementById("turnstile-container");
          if (container && container.childNodes.length === 0) {
            try {
              window.turnstile.render("#turnstile-container", {
                sitekey: siteKey,
                theme: "dark",
                appearance: "interaction-only",
                callback: (token) => {
                  setTurnstileToken(token);
                  setTurnstileFailed(false);
                },
                "error-callback": () => {
                  console.warn("[Turnstile] Verification failed or network blocked.");
                  setTurnstileFailed(true);
                },
                "expired-callback": () => {
                  setTurnstileToken("");
                }
              });
              clearInterval(interval);
            } catch (err) {
              console.warn("[Turnstile] Render error:", err);
              clearInterval(interval);
            }
          }
        }
      };

      renderWidget();
      interval = setInterval(renderWidget, 500);
      slowTimer = setTimeout(() => setTurnstileFailed(true), 10000);
    } else {
      setTurnstileToken("");
    }

    return () => {
      if (interval) clearInterval(interval);
      if (slowTimer) clearTimeout(slowTimer);
    };
  }, [isGuestMode]);

  const guestInputRef = useRef(null);
  const prefilledGuestRef = useRef(Boolean(initialGuestPrefill));

  const generateRandomGuestName = () => {
    const adjectives = sportCfg.auth.guestAdjectives;
    const randomAdj = adjectives[Math.floor(Math.random() * adjectives.length)];
    const randomNum = Math.floor(100000 + Math.random() * 900000);
    return `${randomAdj}_${randomNum}`;
  };

  // Capture resetToken dynamically from URL if present (e.g. from reset link)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("resetToken");
    if (token) {
      setActiveTab("reset");
      setResetToken(token);
      setError("Password reset code detected! Please set your new password.");
      // Clear URL parameter safely
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // OTP Countdown Timer
  useEffect(() => {
    if (activeTab !== "verify_otp") return;

    setOtpCountdown(120);
    setIsOtpExpired(false);

    const timer = setInterval(() => {
      setOtpCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setIsOtpExpired(true);
          setError("Verification code has expired. Please request a new code.");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [activeTab]);

  // Fetch authentication configuration parameters on mount
  useEffect(() => {
    async function fetchConfig() {
      try {
        const response = await fetch("/api/auth/config");
        if (response.ok) {
          const data = await response.json();
          setGoogleClientId(data.googleClientId);
        }
      } catch (err) {
        console.error("Failed to load OAuth configuration:", err);
      }
    }
    fetchConfig();
  }, []);

  // Load Google GIS Script dynamically when clientId is loaded
  useEffect(() => {
    if (!googleClientId) return;

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client?hl=en";
    script.async = true;
    script.defer = true;
    document.body.appendChild(script);

    script.onload = () => {
      if (window.google) {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: handleGoogleCredentialResponse,
        });
        renderGoogleButton();
      }
    };

    return () => {
      if (document.body.contains(script)) {
        document.body.removeChild(script);
      }
    };
  }, [googleClientId]);

  // Render/Re-render Google button when tab changes, guest mode changes, or window resizes
  useEffect(() => {
    if (!googleClientId) return;

    const timer = setTimeout(() => {
      renderGoogleButton();
    }, 50);

    let resizeTimer;
    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        renderGoogleButton();
      }, 150);
    };

    window.addEventListener("resize", handleResize);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", handleResize);
    };
  }, [googleClientId, activeTab, isGuestMode]);

  // Handle guest name auto-generation and focus when entering Guest Mode
  useEffect(() => {
    if (isGuestMode) {
      if (prefilledGuestRef.current) {
        prefilledGuestRef.current = false;
      } else {
        setGuestName(generateRandomGuestName());
      }
      const timer = setTimeout(() => {
        if (guestInputRef.current) {
          guestInputRef.current.focus();
          guestInputRef.current.select();
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isGuestMode]);

  const renderGoogleButton = () => {
    const btnElem = document.getElementById("google-signin-btn");
    if (window.google && btnElem) {
      btnElem.innerHTML = ""; // Clear existing iframe to avoid duplicates

      const parentWidth = btnElem.parentElement
        ? btnElem.parentElement.offsetWidth
        : 350;
      const targetWidth = Math.max(200, Math.min(400, parentWidth));

      window.google.accounts.id.renderButton(btnElem, {
        theme: "outline",
        size: "large",
        width: targetWidth,
        text: "signin_with",
        shape: "pill",
      });
    }
  };

  const handleGoogleCredentialResponse = async (response) => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(withSport("/api/auth/google"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: response.credential }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Google sign-in failed.");
      }
      onAuthSuccess(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const validatePasswordStrength = (pwd) => {
    if (pwd.length < 6) {
      return "Password must be at least 6 characters long.";
    }
    if (!/[A-Z]/.test(pwd)) {
      return "Password must contain at least one uppercase letter.";
    }
    if (!/[0-9]/.test(pwd)) {
      return "Password must contain at least one number.";
    }
    if (!/[^a-zA-Z0-9]/.test(pwd)) {
      return "Password must contain at least one special character (e.g. !, @, #, $, etc.).";
    }
    const p = pwd.toLowerCase();
    const weakBlacklist = [
      "123456",
      "12345678",
      "123456789",
      "12345",
      "password",
      "qwerty",
      "123123",
      "111111",
      "000000",
      "1234567890",
      "pass123",
      "password123",
      "admin123",
      "football123",
    ];
    if (weakBlacklist.includes(p)) {
      return "This password is too common/weak. Please choose a more secure password.";
    }
    if (/^(.)\1+$/.test(p)) {
      return "Password cannot consist of identical repeated characters.";
    }
    return null;
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const trimmedUsername = username.trim();
    const trimmedPassword = password.trim();
    const trimmedEmail = email.trim();

    if (!trimmedUsername || !trimmedPassword) {
      setError("Please fill in both username and password.");
      setLoading(false);
      return;
    }

    if (activeTab === "register") {
      const pwdError = validatePasswordStrength(trimmedPassword);
      if (pwdError) {
        setError(pwdError);
        setLoading(false);
        return;
      }
    }

    try {
      const endpoint =
        activeTab === "login" ? withSport("/api/auth/login") : "/api/auth/register";
      const body = { username: trimmedUsername, password: trimmedPassword };
      if (activeTab === "register" && trimmedEmail) {
        body.email = trimmedEmail;
      }

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 403 && data.requireOtp) {
          setActiveTab("verify_otp");
          setUsername(data.username || username);
        }
        throw new Error(data.message || "An error occurred.");
      }

      if (activeTab === "login") {
        onAuthSuccess(data);
      } else {
        if (data.requireOtp) {
          setActiveTab("verify_otp");
          setUsername(data.username || username);
          setError(data.message);
        } else {
          setActiveTab("login");
          setError(
            "Registration successful! You can now log in with your credentials.",
          );
        }
        setPassword("");
        setEmail("");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtpSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (otp.trim().length !== 6) {
      setError("Please enter the complete 6-digit OTP code.");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), otp: otp.trim() }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "OTP verification failed.");
      }

      setActiveTab("login");
      setError("Account verified successfully! You can now log in.");
      setOtp("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Failed to resend OTP.");
      }
      setError("A new verification code has been sent to your email address.");
      if (data.debugOtp) {
        setOtp(data.debugOtp);
      }
      setOtpCountdown(120);
      setIsOtpExpired(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (!email.trim()) {
      setError("Please enter your email address.");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Request failed.");
      }

      setError("A verification code has been sent to your email address.");
      setActiveTab("reset");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (!resetToken.trim() || !password.trim()) {
      setError("Please fill in both the reset token and your new password.");
      setLoading(false);
      return;
    }

    const pwdError = validatePasswordStrength(password.trim());
    if (pwdError) {
      setError(pwdError);
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: resetToken.trim(),
          password: password.trim(),
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Password could not be reset.");
      }

      setActiveTab("login");
      setError(
        "Password reset successful! You can now log in with your new password.",
      );
      setPassword("");
      setResetToken("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGuestSubmit = (e) => {
    e.preventDefault();
    if (guestName.trim() && !isVerifyingGuest) {
      onGuestLogin(guestName.trim(), turnstileToken || "");
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-4 sm:py-12 relative z-20">
      <div className="glass-panel p-5 sm:p-8 rounded-3xl max-w-md w-full flex flex-col gap-4 sm:gap-6 shadow-2xl animate-scale-in relative overflow-hidden">
        {/* Decorative glows */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-brand-primary/5 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-32 h-32 bg-brand-secondary/5 rounded-full blur-2xl pointer-events-none" />

        {/* Portal Header */}
        <div className="text-center flex flex-col items-center gap-2 border-b border-brand-border/40 pb-3 sm:pb-4">
          <div className="animate-bounce-slow">
            <img 
              src="/assets/logo.png" 
              alt="CrossTeam Clash Logo" 
              className="w-20 h-20 sm:w-24 sm:h-24 object-contain drop-shadow-[0_0_8px_rgba(16,185,129,0.3)]" 
            />
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-wide text-brand-secondary uppercase mt-1 sm:mt-2">
            CROSSTEAM CLASH
          </h2>
          <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider">
            {sportCfg.subtitle}
          </p>
          <SportSelector className="mt-2" />
        </div>

        {/* Guest Onboarding Mode */}
        {isGuestMode ? (
          <form
            onSubmit={handleGuestSubmit}
            className="flex flex-col gap-3 sm:gap-4 animate-scale-in"
          >
            <div className="p-3 bg-amber-500/10 border border-amber-500/25 text-amber-200 rounded-2xl text-[11px] font-bold leading-relaxed flex gap-2">
              <span className="text-base">📢</span>
              <p>
                <strong>Guest Mode:</strong> Global MMR progress is **locked**
                in guest sessions. Register to unlock competitive play and save
                your history!
              </p>
            </div>

            <div className="flex flex-col gap-1 sm:gap-1.5 text-left">
              <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 flex items-center gap-1">
                <User className="w-3.5 h-3.5" /> Temporary Guest Username
              </label>
              <input
                ref={guestInputRef}
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder={sportCfg.auth.guestNamePlaceholder}
                className="w-full bg-brand-dark/60 border border-brand-border text-white rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-500 font-extrabold"
              />
            </div>

            {/* Cloudflare Turnstile Security Widget - invisible unless bot detected */}
            {import.meta.env.VITE_TURNSTILE_SITE_KEY && (
              <div className="flex justify-center my-1">
                <div id="turnstile-container"></div>
              </div>
            )}

            {isVerifyingGuest && turnstileFailed && (
              <p className="text-amber-200 text-xs font-bold text-center">
                Security check could not be completed. Turn off your ad blocker, refresh the page, or log in instead.
              </p>
            )}

            <button
              type="submit"
              disabled={!guestName.trim() || loading || isVerifyingGuest}
              className="btn-neon-primary rounded-xl py-2.5 sm:py-3.5 text-xs font-black uppercase tracking-wider mt-1 sm:mt-2 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <PlayCircle className="w-4.5 h-4.5" /> {isVerifyingGuest ? "Verifying..." : "Join Arena"}
            </button>

            <div className="h-px bg-brand-border/40 my-1" />

            <button
              type="button"
              onClick={() => {
                setIsGuestMode(false);
                setError("");
              }}
              className="text-slate-400 hover:text-brand-primary text-xs font-black uppercase tracking-wider text-center transition-colors cursor-pointer py-1 bg-transparent border-none"
            >
              ← Back to Login / Registration
            </button>
          </form>
        ) : (
          /* Credentials Mode with custom sub-tabs */
          <>
            {/* Standard login / register switches */}
            {(activeTab === "login" || activeTab === "register") && (
              <div className="flex bg-brand-dark/40 p-1 sm:p-1.5 rounded-2xl border border-brand-border">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("login");
                    setError("");
                  }}
                  className={`flex-1 py-2 text-xs font-black uppercase rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                    activeTab === "login"
                      ? "bg-brand-primary text-white shadow-md"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" /> Log In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("register");
                    setError("");
                  }}
                  className={`flex-1 py-2 text-xs font-black uppercase rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                    activeTab === "register"
                      ? "bg-brand-primary text-white shadow-md"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" /> Register
                </button>
              </div>
            )}

            {/* Error & Info Alerts */}
            {error && (
              <div
                className={`p-3.5 rounded-2xl text-xs font-bold flex items-start gap-2 animate-scale-in border text-left ${
                  error.includes("successful") ||
                  error.includes("generated") ||
                  error.includes("detected")
                    ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-200"
                    : "bg-rose-500/10 border-rose-500/25 text-rose-200"
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{error}</p>
              </div>
            )}

            {/* Login & Registration Form Panel */}
            {(activeTab === "login" || activeTab === "register") && (
              <form
                onSubmit={handleAuthSubmit}
                className="flex flex-col gap-3 sm:gap-4 text-left animate-scale-in"
              >
                <div className="flex flex-col gap-1 sm:gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 flex items-center gap-1">
                    <User className="w-3.5 h-3.5" />{" "}
                    {activeTab === "login" ? "Username or Email" : "Username"}
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={
                      activeTab === "login"
                        ? "Enter your username or email..."
                        : "Choose a username..."
                    }
                    disabled={loading}
                    className="w-full bg-brand-dark/60 border border-brand-border text-white rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-500 font-medium"
                  />
                </div>

                {activeTab === "register" && (
                  <div className="flex flex-col gap-1 sm:gap-1.5">
                    <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5" /> Email (For Password
                      Reset)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. email@address.com..."
                      disabled={loading}
                      className="w-full bg-brand-dark/60 border border-brand-border text-white rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-500 font-medium"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-1 sm:gap-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5" /> Password
                    </label>
                    {activeTab === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("forgot");
                          setError("");
                        }}
                        className="text-[9px] uppercase tracking-wider text-slate-400 hover:text-brand-secondary font-black transition-colors shrink-0 bg-transparent border-none p-0 cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      activeTab === "login"
                        ? "Enter your password..."
                        : "**********"
                    }
                    disabled={loading}
                    className="w-full bg-brand-dark/60 border border-brand-border text-white rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-500 font-medium"
                  />
                  {activeTab === "register" && (
                    <ul className="text-xs font-bold leading-normal mt-2 space-y-1 bg-brand-dark/40 border border-brand-border/40 p-2.5 sm:p-3.5 rounded-2xl">
                      <p className="text-[11px] text-slate-400 uppercase tracking-wider font-extrabold mb-0.5">
                        Password Requirements
                      </p>
                      {[
                        {
                          label: "At least 6 characters",
                          met: password.length >= 6,
                        },
                        {
                          label: "At least 1 uppercase letter",
                          met: /[A-Z]/.test(password),
                        },
                        {
                          label: "At least 1 number",
                          met: /[0-9]/.test(password),
                        },
                        {
                          label: "At least 1 special character (!, @, #, etc.)",
                          met: /[^a-zA-Z0-9]/.test(password),
                        },
                      ].map((rule, idx) => (
                        <li key={idx} className="flex items-center gap-1.5">
                          {rule.met ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <X className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          )}
                          <span
                            className={
                              rule.met
                                ? "text-emerald-400/90 transition-colors duration-200"
                                : "text-slate-400 transition-colors duration-200"
                            }
                          >
                            {rule.label}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-neon-primary rounded-xl py-2.5 sm:py-3.5 text-xs font-black uppercase tracking-wider mt-1 sm:mt-2 cursor-pointer flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-4 h-4 fill-white/10" />
                  {loading
                    ? "Please wait..."
                    : activeTab === "login"
                      ? "Log In"
                      : "Register"}
                </button>
              </form>
            )}

            {/* Forgot Password Sub-tab Panel */}
            {activeTab === "forgot" && (
              <form
                onSubmit={handleForgotPasswordSubmit}
                className="flex flex-col gap-3 sm:gap-4 text-left animate-scale-in"
              >
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-slate-300 rounded-2xl text-[11px] font-semibold leading-relaxed flex gap-2">
                  <span className="text-base shrink-0 mt-0.5">ℹ️</span>
                  <p>
                    Enter your registered <strong className="text-white">email address</strong> below. We will send a 6-digit verification code so you can securely reset your password.
                  </p>
                </div>

                <div className="flex flex-col gap-1 sm:gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5" /> Your Registered Email
                    Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="email@yourdomain.com..."
                    disabled={loading}
                    className="w-full bg-brand-dark/60 border border-brand-border text-white rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-500 font-medium"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-neon-primary rounded-xl py-2.5 sm:py-3.5 text-xs font-black uppercase tracking-wider mt-1 sm:mt-2 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Mail className="w-4 h-4" /> Send Reset OTP Code
                </button>

                <div className="h-px bg-brand-border/40 my-1" />

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("login");
                    setError("");
                  }}
                  className="text-slate-400 hover:text-brand-primary text-xs font-black uppercase tracking-wider text-center transition-colors cursor-pointer flex items-center justify-center gap-1.5 py-1 bg-transparent border-none"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Login
                </button>
              </form>
            )}

            {/* Reset Password Sub-tab Panel */}
            {activeTab === "reset" && (
              <form
                onSubmit={handleResetPasswordSubmit}
                className="flex flex-col gap-4 text-left animate-scale-in"
              >
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 flex items-center gap-1">
                    <Key className="w-3.5 h-3.5" /> 6-Digit Password Reset OTP
                    Code
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={resetToken}
                    onChange={(e) =>
                      setResetToken(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="e.g. 123456"
                    disabled={loading}
                    className="w-full bg-slate-900 border border-slate-700 text-white rounded-xl px-4 py-3 text-center text-lg font-black tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all font-mono"
                  />
                </div>

                <div className="flex flex-col gap-1 sm:gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" /> New Secure Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter at least 6 characters..."
                    disabled={loading}
                    className="w-full bg-brand-dark/60 border border-brand-border text-white rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-slate-500 font-medium"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-neon-primary rounded-xl py-2.5 sm:py-3.5 text-xs font-black uppercase tracking-wider mt-1 sm:mt-2 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-4 h-4 fill-white/10" /> Update Password
                </button>

                <div className="h-px bg-brand-border/40 my-1" />

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("login");
                    setError("");
                  }}
                  className="text-slate-400 hover:text-brand-primary text-xs font-black uppercase tracking-wider text-center transition-colors cursor-pointer flex items-center justify-center gap-1.5 py-1 bg-transparent border-none"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Login
                </button>
              </form>
            )}

            {/* Verify OTP Tab Panel */}
            {activeTab === "verify_otp" && (
              <form
                onSubmit={handleVerifyOtpSubmit}
                className="flex flex-col gap-3 sm:gap-4 text-left animate-scale-in"
              >
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-slate-200 rounded-2xl text-[11px] font-semibold leading-relaxed flex gap-2">
                  <span className="text-base shrink-0 mt-0.5">✉️</span>
                  <p>
                    Please enter the 6-digit verification code sent to your
                    email address to activate your account.
                  </p>
                </div>

                <div className="flex flex-col gap-1 sm:gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 flex items-center gap-1">
                    <Key className="w-3.5 h-3.5" /> Enter 6-Digit OTP Code
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="e.g. 123456"
                    disabled={loading || isOtpExpired}
                    className="w-full bg-slate-900 border border-slate-700 text-white rounded-xl px-4 py-2.5 sm:py-3 text-center text-lg font-black tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all font-mono"
                  />
                  <div className="flex justify-between items-center text-[10px] uppercase tracking-wider font-extrabold text-slate-400 mt-1">
                    <span>Code Validity:</span>
                    <span
                      className={
                        otpCountdown <= 30
                          ? "text-rose-500 animate-pulse font-black"
                          : "text-emerald-400 font-bold"
                      }
                    >
                      {Math.floor(otpCountdown / 60)}:
                      {(otpCountdown % 60).toString().padStart(2, "0")}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || otp.length !== 6 || isOtpExpired}
                  className="btn-neon-primary rounded-xl py-2.5 sm:py-3.5 text-xs font-black uppercase tracking-wider mt-1 sm:mt-2 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Shield className="w-4 h-4" /> Verify Account
                </button>

                <div className="flex justify-between items-center text-xs mt-1">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={loading}
                    className="text-emerald-500 hover:text-emerald-400 font-extrabold uppercase tracking-wider transition-colors cursor-pointer bg-transparent border-none p-0"
                  >
                    Resend OTP Code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("login");
                      setError("");
                    }}
                    className="text-slate-400 hover:text-slate-200 font-extrabold uppercase tracking-wider transition-colors cursor-pointer bg-transparent border-none p-0"
                  >
                    Back to Login
                  </button>
                </div>
              </form>
            )}

            {/* Google Sign-In & Guest Controls on main forms */}
            {(activeTab === "login" || activeTab === "register") && (
              <>
                {googleClientId && (
                  <>
                    <div className="flex items-center gap-3 my-1">
                      <div className="h-px bg-brand-border/40 flex-1" />
                      <span className="text-[9px] uppercase tracking-widest font-extrabold text-slate-400">
                        or
                      </span>
                      <div className="h-px bg-brand-border/40 flex-1" />
                    </div>

                    {/* Google Sign-In secure API target container */}
                    <div className="w-full flex justify-center h-[44px]">
                      <div
                        id="google-signin-btn"
                        className="w-full relative z-30"
                      />
                    </div>

                    <div className="h-px bg-brand-border/40 my-1" />
                  </>
                )}

                {/* Switch to Guest Session Link */}
                <button
                  type="button"
                  onClick={() => setIsGuestMode(true)}
                  className="w-full bg-brand-dark/40 hover:bg-brand-primary/10 border border-brand-border/50 hover:border-brand-primary/30 text-slate-400 hover:text-brand-primary rounded-2xl py-3 text-xs font-black uppercase tracking-widest transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <PlayCircle className="w-4 h-4" /> Play as Guest
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
