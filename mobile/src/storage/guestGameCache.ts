import type { AnswerIdentity, DailyAttempt, Difficulty, PlayerOption } from "../api/gameApi";

export interface GuestDailyRecord extends DailyAttempt {
  correctAnswer?: AnswerIdentity;
  commonPlayersDetails?: PlayerOption[];
}

/**
 * Lightweight in-memory session cache for Guest players so their Solo highscores,
 * Career Puzzle best streak, and Daily attempts persist while navigating screens.
 * Signed-in accounts always rely on server-authoritative PostgreSQL state.
 */
interface GuestCacheState {
  singleplayerBest: Record<Difficulty, number>;
  puzzleBestStreak: number;
  dailyAttempts: Record<string, GuestDailyRecord>;
}

const state: GuestCacheState = {
  singleplayerBest: { easy: 0, normal: 0, hard: 0 },
  puzzleBestStreak: 0,
  dailyAttempts: {},
};

export const guestGameCache = {
  getSingleplayerBest(difficulty: Difficulty): number {
    return state.singleplayerBest[difficulty] || 0;
  },
  setSingleplayerBest(difficulty: Difficulty, streak: number): boolean {
    if (streak > (state.singleplayerBest[difficulty] || 0)) {
      state.singleplayerBest[difficulty] = streak;
      return true;
    }
    return false;
  },
  getPuzzleBest(): number {
    return state.puzzleBestStreak;
  },
  setPuzzleBest(streak: number): boolean {
    if (streak > state.puzzleBestStreak) {
      state.puzzleBestStreak = streak;
      return true;
    }
    return false;
  },
  getDailyAttempts(): Record<string, GuestDailyRecord> {
    return { ...state.dailyAttempts };
  },
  setDailyAttempt(date: string, attempt: GuestDailyRecord): void {
    state.dailyAttempts[date] = attempt;
  },
  clear(): void {
    state.singleplayerBest = { easy: 0, normal: 0, hard: 0 };
    state.puzzleBestStreak = 0;
    state.dailyAttempts = {};
  },
};
