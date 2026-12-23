import football from "./football.js";
import basketball from "./basketball.js";

export const DEFAULT_SPORT = "football";

export const SPORTS = {
  football,
  basketball,
};

export const SPORT_LIST = [football, basketball];

export function isRegisteredSport(key) {
  return typeof key === "string" && Object.prototype.hasOwnProperty.call(SPORTS, key);
}

export function getSportConfig(key) {
  if (isRegisteredSport(key)) {
    return SPORTS[key];
  }
  return SPORTS[DEFAULT_SPORT];
}
