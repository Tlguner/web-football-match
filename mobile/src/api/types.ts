export interface UserProfile {
  id: number;
  username: string;
  email?: string | null;
  avatar_url?: string | null;
  mmr: number;
  league: string;
  wins: number;
  losses: number;
  singleplayer_highscore: number;
  puzzle_best_streak: number;
  is_admin?: number;
  xp: number;
  level: number;
  created_at?: string;
}

export interface LoginResponse extends UserProfile {
  token?: string;
}

export interface RegisterResponse {
  message: string;
  requireOtp?: boolean;
  username?: string;
}

export interface MessageResponse {
  message: string;
}

export interface ApiErrorPayload {
  message?: string;
  error?: string;
  requireOtp?: boolean;
  username?: string;
}
