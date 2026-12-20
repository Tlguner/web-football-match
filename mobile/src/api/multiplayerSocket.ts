import { io, type Socket } from "socket.io-client";
import { API_BASE_URL } from "../config/env";
import { getAuthToken } from "../storage/tokenStorage";

export interface PlayerIdentityPayload {
  name: string;
  socketId: string;
  isGuest: boolean;
  mmr: number;
  league: string;
}

export interface AutocompletePlayer {
  name: string;
  market_value: number;
}

export interface AutocompleteTeam {
  name: string;
  league: string | null;
}

export interface RoomPlayerEntry {
  id: string;
  name: string;
  score: number;
}

export interface MatchFoundPayload {
  roomId: string;
  isCustom?: boolean;
  gameMode?: "classic" | "survival";
  regionFilter?: string | string[];
  difficulty?: "all" | "famous" | "elite";
  startingHP?: number;
  targetScore?: number;
  timeLimit?: number;
}

export interface CustomRoomCreatedPayload {
  roomCode: string;
  gameMode: "classic" | "survival";
  regionFilter: string | string[];
  difficulty: "all" | "famous" | "elite";
  startingHP: number;
  targetScore: number;
  timeLimit: number;
}

export interface RoundStartedPayload {
  team1: string;
  team2: string;
  matchCount: number;
}

export interface MatchStatsUpdate {
  mmrChange: string;
  newMMR: number;
  newLeague: string;
}

export interface RoundOverPayload {
  reason: "win" | "timeout" | "skip";
  winner?: string | null;
  answer?: string;
  playerDetails?: {
    name: string;
    country?: string | null;
    position?: string | null;
    market_value?: number | null;
  };
  allAnswers?: {
    name: string;
    country?: string | null;
    position?: string | null;
    market_value?: number | null;
  }[];
  scores?: Record<string, number>;
  isMatchWon?: boolean;
  matchStats?: {
    winnerUpdates?: MatchStatsUpdate | null;
    loserUpdates?: MatchStatsUpdate | null;
  } | null;
  damageDealt?: number;
  playerTier?: string;
}

export interface ChatMessagePayload {
  sender: string;
  message: string;
  isSystem?: boolean;
}

/**
 * Accent- & Turkish-character-insensitive search normalizer for mobile autocomplete.
 */
export function normalizeSearch(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .trim();
}

/**
 * Creates an authenticated Socket.IO client using the Bearer JWT stored in expo-secure-store.
 */
export async function createMultiplayerSocket(): Promise<Socket> {
  const token = await getAuthToken();
  if (!token) {
    throw new Error("Please sign in with an account to connect to online multiplayer.");
  }

  return io(API_BASE_URL, {
    transports: ["websocket"],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 5,
    timeout: 12000,
    auth: {
      token,
    },
  });
}
