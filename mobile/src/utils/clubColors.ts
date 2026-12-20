export interface ClubPalette {
  bg: string;
  border: string;
  text: string;
}

const ICONIC_CLUBS: { match: string[]; palette: ClubPalette }[] = [
  { match: ["real madrid"], palette: { bg: "rgba(248, 250, 252, 0.14)", border: "#fbbf24", text: "#f8fafc" } },
  { match: ["barcelona"], palette: { bg: "rgba(165, 0, 68, 0.22)", border: "#004d98", text: "#fbbf24" } },
  { match: ["atletico", "atlético"], palette: { bg: "rgba(220, 38, 38, 0.2)", border: "#3b82f6", text: "#f8fafc" } },
  { match: ["sevilla"], palette: { bg: "rgba(239, 68, 68, 0.16)", border: "#f8fafc", text: "#fca5a5" } },
  { match: ["manchester united", "man utd"], palette: { bg: "rgba(220, 38, 38, 0.22)", border: "#ef4444", text: "#fde047" } },
  { match: ["manchester city", "man city"], palette: { bg: "rgba(56, 189, 248, 0.2)", border: "#38bdf8", text: "#e0f2fe" } },
  { match: ["liverpool"], palette: { bg: "rgba(200, 16, 46, 0.24)", border: "#ef4444", text: "#fecdd3" } },
  { match: ["chelsea"], palette: { bg: "rgba(37, 99, 235, 0.24)", border: "#3b82f6", text: "#bfdbfe" } },
  { match: ["arsenal"], palette: { bg: "rgba(239, 68, 68, 0.22)", border: "#f87171", text: "#ffffff" } },
  { match: ["tottenham", "spurs"], palette: { bg: "rgba(241, 245, 249, 0.14)", border: "#94a3b8", text: "#f8fafc" } },
  { match: ["bayern"], palette: { bg: "rgba(220, 38, 38, 0.24)", border: "#dc2626", text: "#ffffff" } },
  { match: ["dortmund"], palette: { bg: "rgba(250, 204, 21, 0.22)", border: "#facc15", text: "#fde047" } },
  { match: ["leverkusen"], palette: { bg: "rgba(227, 34, 33, 0.2)", border: "#ef4444", text: "#fca5a5" } },
  { match: ["juventus"], palette: { bg: "rgba(248, 250, 252, 0.14)", border: "#cbd5e1", text: "#ffffff" } },
  { match: ["ac milan", "milan"], palette: { bg: "rgba(220, 38, 38, 0.24)", border: "#dc2626", text: "#fecaca" } },
  { match: ["internazionale", "inter milan", "inter"], palette: { bg: "rgba(29, 78, 216, 0.24)", border: "#2563eb", text: "#93c5fd" } },
  { match: ["napoli"], palette: { bg: "rgba(14, 165, 233, 0.22)", border: "#38bdf8", text: "#e0f2fe" } },
  { match: ["roma"], palette: { bg: "rgba(153, 27, 27, 0.26)", border: "#f59e0b", text: "#fcd34d" } },
  { match: ["paris saint-germain", "psg"], palette: { bg: "rgba(30, 58, 138, 0.28)", border: "#ef4444", text: "#93c5fd" } },
  { match: ["galatasaray"], palette: { bg: "rgba(185, 28, 28, 0.25)", border: "#facc15", text: "#fde047" } },
  { match: ["fenerbahce", "fenerbahçe"], palette: { bg: "rgba(250, 204, 21, 0.2)", border: "#2563eb", text: "#fde047" } },
  { match: ["besiktas", "beşiktaş"], palette: { bg: "rgba(248, 250, 252, 0.14)", border: "#e2e8f0", text: "#ffffff" } },
  { match: ["trabzonspor"], palette: { bg: "rgba(136, 19, 55, 0.26)", border: "#38bdf8", text: "#bae6fd" } },
  { match: ["benfica"], palette: { bg: "rgba(220, 38, 38, 0.22)", border: "#ef4444", text: "#ffffff" } },
  { match: ["porto"], palette: { bg: "rgba(37, 99, 235, 0.22)", border: "#60a5fa", text: "#dbeafe" } },
  { match: ["sporting"], palette: { bg: "rgba(16, 185, 129, 0.22)", border: "#10b981", text: "#a7f3d0" } },
  { match: ["ajax"], palette: { bg: "rgba(239, 68, 68, 0.18)", border: "#f8fafc", text: "#ffffff" } },
  { match: ["al-nassr", "al nassr"], palette: { bg: "rgba(250, 204, 21, 0.22)", border: "#2563eb", text: "#fde047" } },
  { match: ["al-hilal", "al hilal"], palette: { bg: "rgba(37, 99, 235, 0.24)", border: "#60a5fa", text: "#e0f2fe" } },
  { match: ["inter miami"], palette: { bg: "rgba(244, 114, 182, 0.2)", border: "#f472b6", text: "#fbcfe8" } },
];

const FALLBACK_PALETTES: ClubPalette[] = [
  { bg: "rgba(16, 185, 129, 0.16)", border: "rgba(16, 185, 129, 0.55)", text: "#34d399" },
  { bg: "rgba(251, 191, 36, 0.16)", border: "rgba(251, 191, 36, 0.55)", text: "#fbbf24" },
  { bg: "rgba(56, 189, 248, 0.16)", border: "rgba(56, 189, 248, 0.55)", text: "#38bdf8" },
  { bg: "rgba(167, 139, 250, 0.16)", border: "rgba(167, 139, 250, 0.55)", text: "#c4b5fd" },
  { bg: "rgba(251, 113, 133, 0.16)", border: "rgba(251, 113, 133, 0.55)", text: "#fda4af" },
];

export function getClubPalette(clubName: string): ClubPalette {
  const lower = (clubName || "").toLowerCase();
  for (const entry of ICONIC_CLUBS) {
    if (entry.match.some((m) => lower.includes(m))) {
      return entry.palette;
    }
  }
  let hash = 0;
  for (let i = 0; i < lower.length; i++) {
    hash = (hash * 31 + lower.charCodeAt(i)) | 0;
  }
  return FALLBACK_PALETTES[Math.abs(hash) % FALLBACK_PALETTES.length];
}
