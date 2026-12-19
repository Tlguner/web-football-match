/**
 * CrossTeam Clash XP Constants (Display Reference Only)
 * Actual XP calculation and awarding happen strictly server-side on verified answers.
 */
export const XP_PER_LEVEL = 100;

export function getLevelFromXP(xp = 0) {
  return Math.floor(Math.max(0, xp) / XP_PER_LEVEL) + 1;
}
