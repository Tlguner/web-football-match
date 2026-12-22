import { apiRequest } from "./client";
import type {
  LoginResponse,
  MessageResponse,
  RegisterResponse,
  UserProfile,
} from "./types";

export const authApi = {
  login(username: string, password: string) {
    return apiRequest<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: { username, password },
      authenticated: false,
    });
  },

  loginWithGoogle(credential: string) {
    return apiRequest<LoginResponse>("/api/auth/google", {
      method: "POST",
      body: { credential },
      authenticated: false,
    });
  },

  loginWithApple(identityToken: string, fullName?: string | null) {
    return apiRequest<LoginResponse>("/api/auth/apple", {
      method: "POST",
      body: { identityToken, fullName: fullName || undefined },
      authenticated: false,
    });
  },

  register(username: string, password: string, email?: string) {
    return apiRequest<RegisterResponse>("/api/auth/register", {
      method: "POST",
      body: { username, password, email: email || undefined },
      authenticated: false,
    });
  },

  verifyOtp(username: string, otp: string) {
    return apiRequest<MessageResponse>("/api/auth/verify-otp", {
      method: "POST",
      body: { username, otp },
      authenticated: false,
    });
  },

  resendOtp(username: string) {
    return apiRequest<MessageResponse>("/api/auth/resend-otp", {
      method: "POST",
      body: { username },
      authenticated: false,
    });
  },

  forgotPassword(email: string) {
    return apiRequest<MessageResponse>("/api/auth/forgot-password", {
      method: "POST",
      body: { email },
      authenticated: false,
    });
  },

  resetPassword(token: string, password: string) {
    return apiRequest<MessageResponse>("/api/auth/reset-password", {
      method: "POST",
      body: { token, password },
      authenticated: false,
    });
  },

  getMe() {
    return apiRequest<UserProfile>("/api/auth/me", {
      method: "GET",
      authenticated: true,
    });
  },

  logout() {
    return apiRequest<MessageResponse>("/api/auth/logout", {
      method: "POST",
      authenticated: true,
    });
  },

  deleteAccount() {
    return apiRequest<MessageResponse>("/api/auth/delete-account", {
      method: "DELETE",
      authenticated: true,
    });
  },
};
