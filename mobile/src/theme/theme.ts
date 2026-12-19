/**
 * CrossTeam Clash Stadium Pitch Design Tokens
 * Matches the Web dark turf palette with crisp mobile contrast.
 */
export const colors = {
  bgDark: "#0a0f0d",
  bgPitch: "#062a18",
  card: "#121e17",
  cardElevated: "#16291e",
  border: "#1e3527",
  borderBright: "rgba(16, 185, 129, 0.35)",
  primary: "#10b981",       // Neon pitch emerald
  primaryDark: "#059669",
  primarySoft: "rgba(16, 185, 129, 0.14)",
  secondary: "#fbbf24",     // Trophy gold
  secondarySoft: "rgba(251, 191, 36, 0.14)",
  accent: "#f59e0b",
  text: "#f8fafc",
  textMuted: "#94a3b8",
  textDim: "#64748b",
  danger: "#f43f5e",
  dangerSoft: "rgba(244, 63, 94, 0.14)",
  info: "#38bdf8",
  infoSoft: "rgba(56, 189, 248, 0.14)",
  purple: "#a78bfa",
  purpleSoft: "rgba(167, 139, 250, 0.14)",
  white: "#ffffff",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  full: 9999,
} as const;
