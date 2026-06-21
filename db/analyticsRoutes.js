const express = require("express");
const db = require("./db");
const { authenticateToken } = require("./authMiddleware");

const router = express.Router();

/**
 * POST /api/analytics/log
 * Public telemetry logging endpoint
 */
router.post("/log", async (req, res) => {
  const { sessionId, userId, username, eventType, eventData } = req.body;

  if (!sessionId || !eventType) {
    return res.status(400).json({ error: "Missing sessionId or eventType" });
  }

  try {
    const database = await db.getDB();
    const dataString = eventData ? JSON.stringify(eventData) : null;

    await database.run(
      `INSERT INTO analytics_events (session_id, user_id, username, event_type, event_data)
       VALUES (?, ?, ?, ?, ?)`,
      [sessionId, userId || null, username || null, eventType, dataString]
    );

    return res.status(201).json({ success: true });
  } catch (err) {
    console.error("Error logging telemetry event:", err);
    return res.status(500).json({ error: "Database logging failed" });
  }
});

/**
 * GET /api/analytics/stats
 * Secured stats dashboard endpoint for authenticated users (demonstration)
 */
router.get("/stats", authenticateToken, async (req, res) => {
  try {
    const database = await db.getDB();

    // Verify admin role securely (Defense in Depth)
    const userCheck = await database.get("SELECT is_admin FROM users WHERE id = ?", [req.user.id]);
    if (!userCheck || userCheck.is_admin !== 1) {
      return res.status(403).json({ error: "Access denied: Admins only." });
    }

    // 1. Total Visits
    const visitsRow = await database.get(
      "SELECT COUNT(*) as count FROM analytics_events WHERE event_type = 'VISIT'"
    );
    const totalVisits = visitsRow ? visitsRow.count : 0;

    // 2. Unique Sessions
    const sessionsRow = await database.get(
      "SELECT COUNT(DISTINCT session_id) as count FROM analytics_events"
    );
    const uniqueVisitors = sessionsRow ? sessionsRow.count : 0;

    // 3. Single Player Games Started
    const spRow = await database.get(
      "SELECT COUNT(*) as count FROM analytics_events WHERE event_type = 'SINGLEPLAYER_PLAY'"
    );
    const singleplayerGames = spRow ? spRow.count : 0;

    // 4. Multiplayer Matches Joined
    const mpRow = await database.get(
      "SELECT COUNT(*) as count FROM analytics_events WHERE event_type = 'MULTIPLAYER_MATCH'"
    );
    const multiplayerGames = mpRow ? mpRow.count : 0;

    // 5. Active Visitors (sockets currently connected)
    const io = req.app.get("io");
    const activeVisitors = io ? io.sockets.sockets.size : 0;

    // 6. User Registration Stats
    const totalRegRow = await database.get("SELECT COUNT(*) as count FROM users");
    const totalRegistered = totalRegRow ? totalRegRow.count : 0;

    const reg1dRow = await database.get("SELECT COUNT(*) as count FROM users WHERE created_at >= datetime('now', '-1 day')");
    const registrationsLastDay = reg1dRow ? reg1dRow.count : 0;

    const reg7dRow = await database.get("SELECT COUNT(*) as count FROM users WHERE created_at >= datetime('now', '-7 days')");
    const registrationsLastWeek = reg7dRow ? reg7dRow.count : 0;

    const reg30dRow = await database.get("SELECT COUNT(*) as count FROM users WHERE created_at >= datetime('now', '-30 days')");
    const registrationsLastMonth = reg30dRow ? reg30dRow.count : 0;

    // 7. Guesses aggregation (Total & Correct)
    const guesses = await database.all(
      "SELECT event_data FROM analytics_events WHERE event_type = 'GUESS_SUBMIT'"
    );
    
    let totalGuesses = guesses.length;
    let correctGuesses = 0;
    const playerGuessCounts = {};
    const teamSearchCounts = {};

    guesses.forEach(g => {
      try {
        const parsed = JSON.parse(g.event_data);
        if (parsed) {
          if (parsed.correct === true || parsed.correct === 1 || parsed.correct === "true") {
            correctGuesses++;
          }
          if (parsed.player_name) {
            const p = parsed.player_name.trim();
            playerGuessCounts[p] = (playerGuessCounts[p] || 0) + 1;
          }
          if (parsed.team_a) {
            const ta = parsed.team_a.trim();
            teamSearchCounts[ta] = (teamSearchCounts[ta] || 0) + 1;
          }
          if (parsed.team_b) {
            const tb = parsed.team_b.trim();
            teamSearchCounts[tb] = (teamSearchCounts[tb] || 0) + 1;
          }
        }
      } catch (err) {
        // Ignore JSON parse errors
      }
    });

    const correctRatio = totalGuesses > 0 ? Math.round((correctGuesses / totalGuesses) * 100) : 0;

    // Sort top guessed players
    const topPlayers = Object.entries(playerGuessCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    // Sort top searched clubs
    const topClubs = Object.entries(teamSearchCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    // 8. Recent Activity Timeline (last 15 events)
    const recentEventsRows = await database.all(
      `SELECT event_type, username, created_at, event_data
       FROM analytics_events
       ORDER BY created_at DESC
       LIMIT 15`
    );

    const recentEvents = recentEventsRows.map(row => {
      let data = null;
      try {
        if (row.event_data) data = JSON.parse(row.event_data);
      } catch (e) {}
      return {
        event_type: row.event_type,
        username: row.username || "Guest",
        created_at: row.created_at,
        data
      };
    });

    // 9. Daily Activity (last 7 days visits)
    // SQL compatible with both SQLite date functions
    const dailyVisitsRows = await database.all(
      `SELECT strftime('%Y-%m-%d', created_at) as date, COUNT(*) as count
       FROM analytics_events
       WHERE event_type = 'VISIT'
       GROUP BY date
       ORDER BY date DESC
       LIMIT 7`
    );

    return res.status(200).json({
      summary: {
        totalVisits,
        uniqueVisitors,
        singleplayerGames,
        multiplayerGames,
        totalGuesses,
        correctGuesses,
        correctRatio,
        activeVisitors,
        totalRegistered,
        registrationsLastDay,
        registrationsLastWeek,
        registrationsLastMonth
      },
      topPlayers,
      topClubs,
      recentEvents,
      dailyVisits: dailyVisitsRows.reverse()
    });

  } catch (err) {
    console.error("Error generating analytics dashboard stats:", err);
    return res.status(500).json({ error: "Failed to generate analytics stats" });
  }
});

module.exports = router;
