/**
 * Privacy-first telemetry logger for FootGuessr Clash.
 * Generates a session ID using sessionStorage (persists only for the tab session, zero-cookies).
 */

import { getActiveSport } from "../config/sport";

const SESSION_KEY = "footguessr_analytics_session_id";

// Generate or retrieve the session ID
export function getSessionId() {
  let sessionId = sessionStorage.getItem(SESSION_KEY);
  if (!sessionId) {
    sessionId = "sess_" + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
    sessionStorage.setItem(SESSION_KEY, sessionId);
  }
  return sessionId;
}

/**
 * Log a telemetry event to the SQLite database
 * @param {string} eventType - e.g. 'VISIT', 'SINGLEPLAYER_PLAY', 'MULTIPLAYER_MATCH', 'GUESS_SUBMIT'
 * @param {Object} eventData - optional key/value payload
 * @param {Object} user - optional logged-in user object { id, username }
 */
export async function logEvent(eventType, eventData = {}, user = null) {
  try {
    const sessionId = getSessionId();
    const enrichedEventData = {
      sport: getActiveSport(),
      ...eventData,
    };

    // 1. Log to PostHog if initialized and accepted by user
    if (window.posthog) {
      if (user) {
        // Associate actions with the logged-in user securely (Identify)
        window.posthog.identify(user.id.toString(), {
          username: user.username,
          mmr: user.mmr,
          wins: user.wins,
          losses: user.losses
        });
      }

      // Track custom event in PostHog
      window.posthog.capture(eventType, {
        session_id: sessionId,
        ...enrichedEventData
      });
    }

    // 2. Log to Google Analytics if available
    if (typeof window.gtag === "function") {
      window.gtag('event', eventType, {
        session_id: sessionId,
        user_id: user ? user.id.toString() : null,
        username: user ? user.username : null,
        ...enrichedEventData
      });
    }

    // 2. Keep the fire-and-forget call to Express API (Express will just return 200 OK without inserting to DB)
    const payload = {
      sessionId,
      userId: user ? user.id : null,
      username: user ? user.username : null,
      eventType,
      eventData: enrichedEventData
    };

    fetch("/api/analytics/log", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    }).catch(() => {});

  } catch (err) {
    console.warn("Analytics telemetry failed:", err);
  }
}
