import { apiRequest } from "./client";

export type Difficulty = "easy" | "normal" | "hard";
export type DailyResultStatus = "CORRECT" | "INCORRECT" | "TIMEOUT";

export interface TeamInfo {
  id: number;
  name: string;
  league?: string | null;
}

export interface PlayerOption {
  id: number;
  name: string;
  country?: string | null;
  position?: string | null;
  market_value?: number | null;
}

export interface AnswerIdentity {
  id: number;
  name: string;
  league?: string | null;
}

export interface XPResult {
  xpAwarded: number;
  oldXP: number;
  newXP: number;
  oldLevel: number;
  newLevel: number;
  leveledUp: boolean;
}

export interface SingleplayerQuestionResponse {
  questionId: string;
  sessionId: string;
  team1: TeamInfo;
  team2: TeamInfo;
  options: PlayerOption[];
  lives: number;
  streak: number;
}

export interface SingleplayerVerifyResponse {
  isCorrect: boolean;
  timedOut: boolean;
  correctAnswer: AnswerIdentity;
  commonPlayersDetails: PlayerOption[];
  streak: number;
  lives: number;
  gameOver: boolean;
  newHighScore: boolean;
  highScore: number | null;
  accumulatedXP: number;
  xpResult: XPResult | null;
  runXPResult: XPResult | null;
}

export interface DailyAttempt {
  result: DailyResultStatus;
  selectedOptionId: number | null;
  secondsSpent: number;
}

export interface DailyChallengeResponse {
  date: string;
  team1: TeamInfo;
  team2: TeamInfo;
  options: PlayerOption[];
  alreadyAttempted: boolean;
  questionId?: string;
  attempt?: DailyAttempt;
  correctAnswer?: AnswerIdentity;
  commonPlayersDetails?: PlayerOption[];
}

export interface DailyVerifyResponse {
  isCorrect: boolean;
  timedOut: boolean;
  result: DailyResultStatus;
  secondsSpent: number;
  correctAnswer: AnswerIdentity;
  commonPlayersDetails: PlayerOption[];
  xpResult: XPResult | null;
  alreadyRecorded: boolean;
}

export interface DailyHistoryResponse {
  attempts: Record<string, DailyAttempt>;
}

export interface DailyArchiveResponse {
  dates: string[];
}

export interface CareerPathStep {
  name: string;
  league?: string | null;
}

export interface TeamOption {
  id: number;
  name: string;
  league?: string | null;
}

export interface CareerPuzzleQuestionResponse {
  questionId: string;
  sessionId: string;
  playerName: string;
  playerPosition?: string | null;
  playerCountry?: string | null;
  path: CareerPathStep[];
  options: TeamOption[];
  streak: number;
}

export interface CareerPuzzleVerifyResponse {
  isCorrect: boolean;
  timedOut: boolean;
  correctAnswer: AnswerIdentity;
  streak: number;
  bestStreak: number | null;
  newRecord: boolean;
  xpResult: XPResult | null;
}

export interface RankedLeaderboardRow {
  username: string;
  mmr: number;
  league: string;
  wins: number;
  losses: number;
}

export interface SingleplayerLeaderboardRow {
  username: string;
  singleplayer_highscore: number;
  wins: number;
  losses: number;
}

export interface AdminAnalyticsResponse {
  summary: {
    totalVisits: number;
    uniqueVisitors: number;
    singleplayerGames: number;
    multiplayerGames: number;
    totalGuesses: number;
    correctGuesses: number;
    correctRatio: number;
    activeVisitors: number;
    totalRegistered: number;
    registrationsLastDay: number;
    registrationsLastWeek: number;
    registrationsLastMonth: number;
  };
  topPlayers: { name: string; count: number }[];
  topClubs: { name: string; count: number }[];
  recentEvents: {
    event_type: string;
    username: string;
    created_at: string;
    data: Record<string, unknown> | null;
  }[];
  dailyVisits: { date: string; count: number }[];
}

export const gameApi = {
  getSingleplayerQuestion(
    difficulty: Difficulty,
    opts?: { sessionId?: string | null; newSession?: boolean }
  ): Promise<SingleplayerQuestionResponse> {
    const params = new URLSearchParams({ difficulty });
    if (opts?.newSession) {
      params.set("newSession", "1");
    } else if (opts?.sessionId) {
      params.set("sessionId", opts.sessionId);
    }
    return apiRequest<SingleplayerQuestionResponse>(
      `/api/game/singleplayer/question?${params.toString()}`
    );
  },

  getDailyChallenge(date?: string | null): Promise<DailyChallengeResponse> {
    const query = date ? `?date=${encodeURIComponent(date)}` : "";
    return apiRequest<DailyChallengeResponse>(`/api/game/daily${query}`);
  },

  startDailyChallenge(questionId: string): Promise<{ started: boolean }> {
    return apiRequest<{ started: boolean }>("/api/game/daily/start", {
      method: "POST",
      body: { questionId },
    });
  },

  getDailyHistory(): Promise<DailyHistoryResponse> {
    return apiRequest<DailyHistoryResponse>("/api/game/daily/history");
  },

  getDailyArchive(): Promise<DailyArchiveResponse> {
    return apiRequest<DailyArchiveResponse>("/api/game/daily/archive");
  },

  getCareerPuzzleQuestion(opts?: {
    sessionId?: string | null;
    newSession?: boolean;
  }): Promise<CareerPuzzleQuestionResponse> {
    const params = new URLSearchParams();
    if (opts?.newSession) {
      params.set("newSession", "1");
    } else if (opts?.sessionId) {
      params.set("sessionId", opts.sessionId);
    }
    const qs = params.toString();
    return apiRequest<CareerPuzzleQuestionResponse>(
      `/api/game/puzzle/question${qs ? `?${qs}` : ""}`
    );
  },

  verifyAnswer<T>(
    questionId: string,
    selectedOptionId: number | null
  ): Promise<T> {
    return apiRequest<T>("/api/game/verify-answer", {
      method: "POST",
      body: { questionId, selectedOptionId },
    });
  },

  getRankedLeaderboard(): Promise<RankedLeaderboardRow[]> {
    return apiRequest<RankedLeaderboardRow[]>(
      "/api/auth/leaderboard?type=ranked",
      { authenticated: false }
    );
  },

  getSingleplayerLeaderboard(): Promise<SingleplayerLeaderboardRow[]> {
    return apiRequest<SingleplayerLeaderboardRow[]>(
      "/api/auth/leaderboard?type=singleplayer",
      { authenticated: false }
    );
  },

  getAdminAnalytics(): Promise<AdminAnalyticsResponse> {
    return apiRequest<AdminAnalyticsResponse>("/api/analytics/stats");
  },
};
