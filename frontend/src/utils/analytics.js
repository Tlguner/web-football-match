/**
 * Privacy-first telemetry logger for FootGuessr Clash.
 * Generates a session ID using sessionStorage (persists only for the tab session, zero-cookies).
 */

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
    const payload = {
      sessionId,
      userId: user ? user.id : null,
      username: user ? user.username : null,
      eventType,
      eventData
    };

    // Fire-and-forget logging. Failures are caught and silenced to not impact gameplay.
    fetch("/api/analytics/log", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    }).catch(err => {
      console.warn("Analytics telemetry failed to log:", err.message);
    });
  } catch (err) {
    // Fail silently in production
    console.warn("Analytics failed:", err);
  }
}
