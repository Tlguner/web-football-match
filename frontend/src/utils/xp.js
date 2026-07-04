/**
 * CrossTeam Clash XP Calculator
 * Calculates XP earned based on game mode, difficulty, time taken, and streak.
 */

/**
 * Calculate XP for a correct answer.
 *
 * @param {object} params
 * @param {"singleplayer"|"daily"|"multiplayer"} params.source - Game mode
 * @param {"easy"|"normal"|"hard"} params.difficulty - Only for singleplayer
 * @param {number} params.timeRemaining - Seconds remaining on timer (0-15 for SP, 0-30 for daily)
 * @param {number} params.maxTime - Max timer seconds for this mode
 * @param {number} params.streak - Current streak count (for singleplayer)
 * @returns {number} XP to award
 */
export function calculateXP({ source, difficulty = "normal", timeRemaining = 0, maxTime = 15, streak = 0 }) {
  if (source === "multiplayer") {
    // Multiplayer: flat 10 XP per correct answer, no modifiers
    return 10;
  }

  let base = 10;

  // Difficulty multiplier (singleplayer only)
  if (source === "singleplayer") {
    if (difficulty === "hard") base = 20; // 2x
    else if (difficulty === "normal") base = 15;
    else base = 10; // easy
  }

  // Daily mode base
  if (source === "daily") {
    base = 15;
  }

  // Speed bonus: answered in ≤ 1/3 of the timer
  const speedBonus = timeRemaining >= Math.ceil(maxTime * (2 / 3)) ? 5 : 0;

  // Streak bonus (singleplayer only)
  let streakBonus = 0;
  if (source === "singleplayer") {
    if (streak >= 10) streakBonus = 10;
    else if (streak >= 5) streakBonus = 5;
  }

  return base + speedBonus + streakBonus;
}

/**
 * Award XP to authenticated user via API.
 * Silently fails if user is a guest or the request fails.
 *
 * @param {number} xpAmount - XP to award
 * @param {"singleplayer"|"daily"|"multiplayer"} source - Game mode
 * @returns {Promise<{newXP: number, newLevel: number, leveledUp: boolean} | null>}
 */
export async function awardXP(xpAmount, source) {
  try {
    const res = await fetch("/api/auth/award-xp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ xp: xpAmount, source }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
