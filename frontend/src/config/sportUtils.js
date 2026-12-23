import { DEFAULT_SPORT, isRegisteredSport } from "./sports/index.js";

/**
 * Pure helper: appends `sport=<sport>` to a relative URL path, handling existing query strings.
 */
export function buildSportUrl(path, sport = DEFAULT_SPORT) {
  if (typeof path !== "string" || !path) return path;
  const active = isRegisteredSport(sport) ? sport : DEFAULT_SPORT;
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}sport=${encodeURIComponent(active)}`;
}

/**
 * Pure helper: returns `key` unchanged for football, or `<key>_<sport>` for other sports.
 */
export function buildSportStorageKey(key, sport = DEFAULT_SPORT) {
  const active = isRegisteredSport(sport) ? sport : DEFAULT_SPORT;
  if (active === DEFAULT_SPORT) {
    return key;
  }
  return `${key}_${active}`;
}
