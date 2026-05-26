import React, { useState, useEffect } from "react";
import { Shield, Lock, User, UserPlus, LogIn, PlayCircle, Sparkles, AlertCircle, Mail, Key, ArrowLeft } from "lucide-react";

export default function AuthScreen({ onAuthSuccess, onGuestLogin }) {
  const [activeTab, setActiveTab] = useState("login"); // "login", "register", "forgot", "reset"
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [guestName, setGuestName] = useState("");
  const [isGuestMode, setIsGuestMode] = useState(false);
  const [googleClientId, setGoogleClientId] = useState("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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

  // Load Google GIS Script dynamically when clientId is loaded or tab changes
  useEffect(() => {
    if (!googleClientId) return;

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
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
      // Safely check if script is parent of body before removing
      if (document.body.contains(script)) {
        document.body.removeChild(script);
      }
    };
  }, [googleClientId, activeTab, isGuestMode]);

  const renderGoogleButton = () => {
    if (window.google && document.getElementById("google-signin-btn")) {
      window.google.accounts.id.renderButton(
        document.getElementById("google-signin-btn"),
        { theme: "outline", size: "large", width: "100%", text: "signin_with", shape: "pill" }
      );
    }
  };

  const handleGoogleCredentialResponse = async (response) => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/google", {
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

    if (activeTab === "register" && trimmedPassword.length < 6) {
      setError("Password must be at least 6 characters long.");
      setLoading(false);
      return;
    }

    try {
      const endpoint = activeTab === "login" ? "/api/auth/login" : "/api/auth/register";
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
        throw new Error(data.message || "An error occurred.");
      }

      if (activeTab === "login") {
        onAuthSuccess(data);
      } else {
        setActiveTab("login");
        setError("Registration successful! You can now log in with your credentials.");
        setPassword("");
        setEmail("");
      }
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

      setError(`Reset token generated! Please retrieve it from server console logs and enter below.`);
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

    if (password.trim().length < 6) {
      setError("New password must be at least 6 characters long.");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken.trim(), password: password.trim() }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Password could not be reset.");
      }

      setActiveTab("login");
      setError("Password reset successful! You can now log in with your new password.");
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
    if (guestName.trim()) {
      onGuestLogin(guestName.trim());
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-12 relative z-20">
      <div className="glass-panel p-8 rounded-3xl max-w-md w-full flex flex-col gap-6 shadow-2xl animate-scale-in relative overflow-hidden">
        {/* Decorative glows */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-brand-primary/5 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-32 h-32 bg-brand-secondary/5 rounded-full blur-2xl pointer-events-none" />

        {/* Portal Header */}
        <div className="text-center flex flex-col items-center gap-2 border-b border-brand-border/20 pb-4">
          <div className="bg-brand-primary p-3 rounded-2xl text-white shadow-[0_4px_12px_rgba(22,163,74,0.25)] animate-bounce-slow">
            <Shield className="w-8 h-8 fill-white/10" />
          </div>
          <h2 className="text-2xl font-black tracking-wide text-slate-900 uppercase mt-2">
            CROSSTEAM CLASH
          </h2>
          <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">
            Football Grid Arena
          </p>
        </div>

        {/* Guest Onboarding Mode */}
        {isGuestMode ? (
          <form onSubmit={handleGuestSubmit} className="flex flex-col gap-4 animate-scale-in">
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-[11px] font-bold leading-relaxed flex gap-2">
              <span className="text-lg">📢</span>
              <p>
                <strong>Guest Mode:</strong> Global MMR progress is **locked** in guest sessions. Register to unlock competitive play and save your history!
              </p>
            </div>

            <div className="flex flex-col gap-1.5 text-left">
              <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500 flex items-center gap-1">
                <User className="w-3.5 h-3.5" /> Temporary Guest Username
              </label>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g. Striker_99..."
                className="w-full bg-slate-100 border border-slate-200 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all placeholder:text-slate-450 font-extrabold"
              />
            </div>

            <button
              type="submit"
              disabled={!guestName.trim()}
              className="btn-neon-primary rounded-xl py-3.5 text-xs font-black uppercase tracking-wider mt-2 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <PlayCircle className="w-4.5 h-4.5" /> Join Arena
            </button>

            <div className="h-px bg-slate-200 my-1" />

            <button
              type="button"
              onClick={() => {
                setIsGuestMode(false);
                setError("");
              }}
              className="text-slate-500 hover:text-emerald-600 text-xs font-black uppercase tracking-wider text-center transition-colors cursor-pointer py-1"
            >
              ← Back to Login / Registration
            </button>
          </form>
        ) : (
          /* Credentials Mode with custom sub-tabs */
          <>
            {/* Standard login / register switches */}
            {(activeTab === "login" || activeTab === "register") && (
              <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
                <button
                  onClick={() => {
                    setActiveTab("login");
                    setError("");
                  }}
                  className={`flex-1 py-2 text-xs font-black uppercase rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                    activeTab === "login"
                      ? "bg-white text-emerald-600 shadow-sm"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" /> Log In
                </button>
                <button
                  onClick={() => {
                    setActiveTab("register");
                    setError("");
                  }}
                  className={`flex-1 py-2 text-xs font-black uppercase rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                    activeTab === "register"
                      ? "bg-white text-emerald-600 shadow-sm"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" /> Register
                </button>
              </div>
            )}

            {/* Error & Info Alerts */}
            {error && (
              <div className={`p-3.5 rounded-2xl text-xs font-bold flex items-start gap-2 animate-scale-in border text-left ${
                error.includes("successful") || error.includes("generated") || error.includes("detected")
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-800"
              }`}>
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{error}</p>
              </div>
            )}

            {/* Login & Registration Form Panel */}
            {(activeTab === "login" || activeTab === "register") && (
              <form onSubmit={handleAuthSubmit} className="flex flex-col gap-4 text-left animate-scale-in">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500 flex items-center gap-1">
                    <User className="w-3.5 h-3.5" /> Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username..."
                    disabled={loading}
                    className="w-full bg-slate-100 border border-slate-200 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all placeholder:text-slate-450 font-medium"
                  />
                </div>

                {activeTab === "register" && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500 flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5" /> Email (For Password Reset)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. email@address.com..."
                      disabled={loading}
                      className="w-full bg-slate-100 border border-slate-200 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all placeholder:text-slate-450 font-medium"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500 flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5" /> Password
                    </label>
                    {activeTab === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("forgot");
                          setError("");
                        }}
                        className="text-[9px] uppercase tracking-wider text-slate-455 hover:text-brand-primary font-black transition-colors shrink-0"
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={activeTab === "login" ? "Enter your password..." : "At least 6 characters..."}
                    disabled={loading}
                    className="w-full bg-slate-100 border border-slate-200 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all placeholder:text-slate-450 font-medium"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-neon-primary rounded-xl py-3.5 text-xs font-black uppercase tracking-wider mt-2 cursor-pointer flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-4 h-4 fill-white/10" />
                  {loading ? "Please wait..." : activeTab === "login" ? "Log In" : "Register"}
                </button>
              </form>
            )}

            {/* Forgot Password Sub-tab Panel */}
            {activeTab === "forgot" && (
              <form onSubmit={handleForgotPasswordSubmit} className="flex flex-col gap-4 text-left animate-scale-in">
                <div className="p-3.5 bg-brand-primary/5 border border-brand-primary/20 text-slate-700 rounded-2xl text-[11px] font-semibold leading-relaxed flex gap-2">
                  <span className="text-base shrink-0 mt-0.5">ℹ️</span>
                  <p>
                    Enter your registered **Email address** below. We will generate a secure reset token and output it inside the backend server console logs.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500 flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5" /> Your Registered Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="email@yourdomain.com..."
                    disabled={loading}
                    className="w-full bg-slate-100 border border-slate-200 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all placeholder:text-slate-450 font-medium"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-neon-primary rounded-xl py-3.5 text-xs font-black uppercase tracking-wider mt-2 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Mail className="w-4 h-4" /> Send Reset Token
                </button>

                <div className="h-px bg-slate-200 my-1" />

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("login");
                    setError("");
                  }}
                  className="text-slate-500 hover:text-emerald-600 text-xs font-black uppercase tracking-wider text-center transition-colors cursor-pointer flex items-center justify-center gap-1.5 py-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Login
                </button>
              </form>
            )}

            {/* Reset Password Sub-tab Panel */}
            {activeTab === "reset" && (
              <form onSubmit={handleResetPasswordSubmit} className="flex flex-col gap-4 text-left animate-scale-in">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500 flex items-center gap-1">
                    <Key className="w-3.5 h-3.5" /> Password Reset Code (Token)
                  </label>
                  <input
                    type="text"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Enter the 40-character reset token from server logs..."
                    disabled={loading}
                    className="w-full bg-slate-100 border border-slate-200 text-slate-900 rounded-xl px-4 py-3 text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all placeholder:text-slate-450 font-mono font-bold"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" /> New Secure Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter at least 6 characters..."
                    disabled={loading}
                    className="w-full bg-slate-100 border border-slate-200 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all placeholder:text-slate-450 font-medium"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-neon-primary rounded-xl py-3.5 text-xs font-black uppercase tracking-wider mt-2 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-4 h-4 fill-white/10" /> Update Password
                </button>

                <div className="h-px bg-slate-200 my-1" />

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("login");
                    setError("");
                  }}
                  className="text-slate-500 hover:text-emerald-600 text-xs font-black uppercase tracking-wider text-center transition-colors cursor-pointer flex items-center justify-center gap-1.5 py-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Login
                </button>
              </form>
            )}

            {/* Google Sign-In & Guest Controls on main forms */}
            {(activeTab === "login" || activeTab === "register") && (
              <>
                <div className="flex items-center gap-3 my-1">
                  <div className="h-px bg-slate-200 flex-1" />
                  <span className="text-[9px] uppercase tracking-widest font-extrabold text-slate-400">or</span>
                  <div className="h-px bg-slate-200 flex-1" />
                </div>

                {/* Google Sign-In secure API target container */}
                <div className="w-full flex justify-center h-[44px]">
                  <div id="google-signin-btn" className="w-full relative z-30" />
                </div>

                <div className="h-px bg-slate-200 my-1" />

                {/* Switch to Guest Session Link */}
                <button
                  onClick={() => setIsGuestMode(true)}
                  className="text-slate-500 hover:text-emerald-600 text-xs font-black uppercase tracking-wider text-center transition-colors cursor-pointer flex items-center justify-center gap-1.5 py-1"
                >
                  <PlayCircle className="w-4 h-4" /> Play as Guest without Account
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
