import { useState, useEffect } from "react";
import {
  DEFAULT_SPORT,
  isRegisteredSport,
  getSportConfig,
} from "./sports/index.js";
import { buildSportUrl, buildSportStorageKey } from "./sportUtils.js";

export const ACTIVE_SPORT_STORAGE_KEY = "crossteam_active_sport";
export const GUEST_PREFILL_STORAGE_KEY = "crossteam_guest_name_prefill";

let verifiedSport = DEFAULT_SPORT;
let cachedEnabledSports = null;
let enabledSportsPromise = null;

/**
 * Returns the compile-time locked sport when VITE_SPORT is set (for future standalone sites).
 */
export function getLockedSport() {
  const raw =
    typeof import.meta !== "undefined" && import.meta.env
      ? import.meta.env.VITE_SPORT
      : "";
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (normalized && isRegisteredSport(normalized)) {
    return normalized;
  }
  return null;
}

/**
 * Returns the currently active sport key: locked sport > verified boot preference > football.
 */
export function getActiveSport() {
  return getLockedSport() || verifiedSport || DEFAULT_SPORT;
}

/**
 * Returns the active sport's UI configuration object.
 */
export function getActiveSportConfig() {
  return getSportConfig(getActiveSport());
}

/**
 * Pure helper: appends `sport=<active>` to a relative API path, handling existing query strings.
 */
export function withSport(path, sport = getActiveSport()) {
  return buildSportUrl(path, sport);
}

/**
 * Pure helper: returns `key` unchanged for football, or `<key>_<sport>` for other sports.
 */
export function sportKey(key, sport = getActiveSport()) {
  return buildSportStorageKey(key, sport);
}

function parseEnabledList(rawList) {
  if (!Array.isArray(rawList)) return [DEFAULT_SPORT];
  const valid = rawList
    .map((s) => (typeof s === "string" ? s.trim().toLowerCase() : ""))
    .filter((s) => isRegisteredSport(s));
  return valid.length > 0 ? Array.from(new Set(valid)) : [DEFAULT_SPORT];
}

function applyDocumentTitle(sportKeyValue) {
  if (typeof document !== "undefined") {
    const cfg = getSportConfig(sportKeyValue);
    if (cfg?.pageTitle) {
      document.title = cfg.pageTitle;
    }
  }
}

async function fetchEnabledSportsWithTimeout(timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("/api/auth/config", {
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, enabledSports: [DEFAULT_SPORT] };
    }
    const data = await response.json();
    const list = parseEnabledList(data.enabledSports);
    cachedEnabledSports = list;
    return { ok: true, enabledSports: list };
  } catch {
    return { ok: false, enabledSports: [DEFAULT_SPORT] };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Boot initializer called in main.jsx before React render().
 * - Never blocks when the requested sport is football (zero latency overhead).
 * - For non-football requests (?sport= or saved localStorage), verifies against /api/auth/config (max 5s).
 * - If the sport is disabled on the server, deletes the saved preference and boots in football.
 * - If /api/auth/config fails/times out, boots in football for this load without deleting saved preference.
 */
export async function initSport() {
  const locked = getLockedSport();
  if (locked) {
    verifiedSport = locked;
    cachedEnabledSports = [locked];
    applyDocumentTitle(locked);
    return locked;
  }

  let requestedFromUrl = null;
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const urlSport = params.get("sport");
    if (urlSport !== null) {
      requestedFromUrl = urlSport.trim().toLowerCase();
      params.delete("sport");
      const nextSearch = params.toString();
      const nextUrl =
        window.location.pathname +
        (nextSearch ? `?${nextSearch}` : "") +
        window.location.hash;
      window.history.replaceState({}, document.title, nextUrl);
    }
  }

  let storedSport = null;
  if (typeof localStorage !== "undefined") {
    try {
      const saved = localStorage.getItem(ACTIVE_SPORT_STORAGE_KEY);
      if (saved) storedSport = saved.trim().toLowerCase();
    } catch {
      // Ignore storage access errors
    }
  }

  const requested = requestedFromUrl || storedSport || DEFAULT_SPORT;

  if (!isRegisteredSport(requested) || requested === DEFAULT_SPORT) {
    verifiedSport = DEFAULT_SPORT;
    applyDocumentTitle(DEFAULT_SPORT);
    return DEFAULT_SPORT;
  }

  // Verify non-football sport against server before mounting app (prevents /api/auth/me 400 logout)
  const { ok, enabledSports } = await fetchEnabledSportsWithTimeout(5000);
  if (ok) {
    if (enabledSports.includes(requested)) {
      verifiedSport = requested;
      if (typeof localStorage !== "undefined") {
        try {
          localStorage.setItem(ACTIVE_SPORT_STORAGE_KEY, requested);
        } catch {
          // Ignore storage write errors
        }
      }
    } else {
      // Server explicitly disabled this sport: clear stale preference and fall back to football
      verifiedSport = DEFAULT_SPORT;
      if (typeof localStorage !== "undefined") {
        try {
          localStorage.removeItem(ACTIVE_SPORT_STORAGE_KEY);
        } catch {
          // Ignore storage remove errors
        }
      }
    }
  } else {
    // Network/timeout failure: keep stored preference intact, fall back to football for this visit
    verifiedSport = DEFAULT_SPORT;
  }

  applyDocumentTitle(verifiedSport);
  return verifiedSport;
}

/**
 * React hook returning enabled sports from /api/auth/config in the background.
 * Defaults to ["football"] until loaded or if the request fails.
 */
export function useEnabledSports() {
  const locked = getLockedSport();
  const [enabledSports, setEnabledSports] = useState(() => {
    if (locked) return [locked];
    return cachedEnabledSports || [DEFAULT_SPORT];
  });

  useEffect(() => {
    if (locked || cachedEnabledSports) {
      return;
    }

    let cancelled = false;
    if (!enabledSportsPromise) {
      enabledSportsPromise = fetchEnabledSportsWithTimeout(5000).then((res) => {
        enabledSportsPromise = null;
        return res.enabledSports;
      });
    }

    enabledSportsPromise.then((list) => {
      if (!cancelled) {
        setEnabledSports(list);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [locked]);

  return enabledSports;
}

/**
 * Persists selected sport and performs a clean full-page reload so socket and screen state reset.
 * For guest sessions, clears single-use Turnstile token + guest session and returns to /auth with nickname prefilled.
 */
export function switchSport(nextSport, { isGuest = false, guestName = "" } = {}) {
  if (getLockedSport()) return;
  const normalized =
    typeof nextSport === "string" ? nextSport.trim().toLowerCase() : "";
  if (!isRegisteredSport(normalized)) return;
  if (normalized === getActiveSport()) return;

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(ACTIVE_SPORT_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage write errors
    }
  }

  if (typeof window === "undefined") return;

  if (isGuest) {
    const existingGuest =
      guestName || sessionStorage.getItem("crossteam_clash_guest_name") || "";
    sessionStorage.removeItem("crossteam_clash_guest_name");
    sessionStorage.removeItem("crossteam_clash_turnstile_token");
    if (existingGuest) {
      sessionStorage.setItem(GUEST_PREFILL_STORAGE_KEY, existingGuest);
    }
    window.location.assign("/auth");
    return;
  }

  window.location.assign("/menu");
}
