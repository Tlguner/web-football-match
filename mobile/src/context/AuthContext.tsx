import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authApi } from "../api/authApi";
import { ApiClientError } from "../api/client";
import type { LoginResponse, UserProfile } from "../api/types";
import {
  clearAuthToken,
  clearGuestName,
  getAuthToken,
  getSavedGuestName,
  saveAuthToken,
  saveGuestName,
} from "../storage/tokenStorage";
import { guestGameCache } from "../storage/guestGameCache";

interface AuthContextValue {
  user: UserProfile | null;
  isGuest: boolean;
  guestName: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (username: string, password: string) => Promise<LoginResponse>;
  loginWithGoogle: (credential: string) => Promise<LoginResponse>;
  loginWithApple: (identityToken: string, fullName?: string | null) => Promise<LoginResponse>;
  loginAsGuest: (nickname: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateUserLocal: (patch: Partial<UserProfile>) => void;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [guestName, setGuestName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore session from expo-secure-store on app launch
  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        const token = await getAuthToken();
        if (token) {
          try {
            const profile = await authApi.getMe();
            if (mounted) {
              setUser(profile);
              setIsGuest(false);
              setGuestName(null);
            }
            return;
          } catch (err) {
            // Clear invalid/expired tokens cleanly (401/403)
            if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
              await clearAuthToken();
            }
          }
        }

        const savedGuest = await getSavedGuestName();
        if (savedGuest && mounted) {
          setIsGuest(true);
          setGuestName(savedGuest);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    bootstrap();
    return () => {
      mounted = false;
    };
  }, []);

  const applyAuthSession = useCallback(async (res: LoginResponse) => {
    if (!res.token) {
      throw new ApiClientError("Server did not return a mobile authentication token.", 500);
    }
    await saveAuthToken(res.token);
    await clearGuestName();

    const { token: _token, ...profile } = res;
    setUser(profile);
    setIsGuest(false);
    setGuestName(null);
    return res;
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await authApi.login(username, password);
      return applyAuthSession(res);
    },
    [applyAuthSession]
  );

  const loginWithGoogle = useCallback(
    async (credential: string) => {
      const res = await authApi.loginWithGoogle(credential);
      return applyAuthSession(res);
    },
    [applyAuthSession]
  );

  const loginWithApple = useCallback(
    async (identityToken: string, fullName?: string | null) => {
      const res = await authApi.loginWithApple(identityToken, fullName);
      return applyAuthSession(res);
    },
    [applyAuthSession]
  );

  const loginAsGuest = useCallback(async (nickname: string) => {
    const clean = nickname.trim().slice(0, 16) || "Guest";
    await clearAuthToken();
    await saveGuestName(clean);
    setUser(null);
    setIsGuest(true);
    setGuestName(clean);
  }, []);

  const logout = useCallback(async () => {
    if (user) {
      try {
        await authApi.logout();
      } catch {
        // Proceed with local token cleanup even if offline
      }
    }
    await clearAuthToken();
    await clearGuestName();
    guestGameCache.clear();
    setUser(null);
    setIsGuest(false);
    setGuestName(null);
  }, [user]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const profile = await authApi.getMe();
    setUser(profile);
  }, [user]);

  const updateUserLocal = useCallback((patch: Partial<UserProfile>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const deleteAccount = useCallback(async () => {
    await authApi.deleteAccount();
    await clearAuthToken();
    await clearGuestName();
    guestGameCache.clear();
    setUser(null);
    setIsGuest(false);
    setGuestName(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isGuest,
        guestName,
        isAuthenticated: Boolean(user || isGuest),
        loading,
        login,
        loginWithGoogle,
        loginWithApple,
        loginAsGuest,
        logout,
        refreshProfile,
        updateUserLocal,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
