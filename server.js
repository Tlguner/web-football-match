const fs = require("fs");
const path = require("path");

// Safe, lightweight, zero-dependency .env parser for development environments
try {
  const envPath = path.join(__dirname, ".env");
  if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, "utf8");
    envConfig.split("\n").forEach((line) => {
      const parts = line.split("=");
      if (parts.length >= 2) {
        const key = parts[0].trim();
        const value = parts
          .slice(1)
          .join("=")
          .trim()
          .replace(/^['"]|['"]$/g, "");
        if (key && !process.env[key]) {
          process.env[key] = value;
        }
      }
    });
    console.log(
      "[Config] Loaded environment variables from .env successfully.",
    );
  }
} catch (err) {
  console.warn("[Config] Failed to load .env file:", err.message);
}

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const db = require("./db/db");
const authRoutes = require("./db/authRoutes");
const gameRoutes = require("./db/gameRoutes");
const analyticsRoutes = require("./db/analyticsRoutes");
const { extractSocketToken, verifyTokenString } = require("./db/authMiddleware");
const {
  DEFAULT_SPORT,
  getSport,
  parseSport,
  stripDisambiguationYear,
  calculateDamageForSport,
} = require("./db/sports");

function findMatchingAnswer(guess, candidates) {
  if (typeof guess !== "string" || !Array.isArray(candidates)) return null;
  const formatted = guess.toLowerCase().trim();
  if (!formatted) return null;
  const exact = candidates.find((p) => p.name.toLowerCase().trim() === formatted);
  if (exact) return exact;
  return candidates.find((p) => stripDisambiguationYear(p.name) === formatted) || null;
}

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Security Headers Middleware to resolve ZAP scan alerts
app.use((req, res, next) => {
  // Prevent clickjacking
  res.setHeader("X-Frame-Options", "SAMEORIGIN");

  // Prevent MIME-sniffing
  res.setHeader("X-Content-Type-Options", "nosniff");

  // Strict Transport Security (HSTS)
  res.setHeader(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );

  // Strict Content Security Policy (no unsafe-eval or unsafe-inline in script-src)
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; " +
      "script-src 'self' https://accounts.google.com/gsi/client https://challenges.cloudflare.com https://eu-assets.i.posthog.com https://*.posthog.com; " +
      "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com; " +
      "img-src 'self' data: https://*.googleusercontent.com https://lh3.googleusercontent.com https://accounts.google.com; " +
      "frame-src 'self' https://accounts.google.com https://challenges.cloudflare.com; " +
      "connect-src 'self' wss://crossteam-clash.onrender.com ws://localhost:* http://localhost:* https://eu.i.posthog.com https://eu-assets.i.posthog.com https://accounts.google.com https://challenges.cloudflare.com; " +
      "frame-ancestors 'self'; " +
      "form-action 'self'; " +
      "object-src 'none'; " +
      "base-uri 'self';",
  );

  next();
});

const server = http.createServer(app);

// Configure Server with dynamic CORS origin to prevent Cross-Domain Misconfiguration
// and restrict transport to WebSockets to prevent Session ID exposure in URL rewrites
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      // Allow requests with no origin (like native mobile apps, curl, or same-origin)
      if (!origin) {
        return callback(null, true);
      }

      try {
        const parsed = new URL(origin);
        const host = parsed.hostname.toLowerCase();
        const extraAllowed = (process.env.ALLOWED_ORIGINS || "")
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);

        const isProdOrigin =
          host === "crossteam-clash.onrender.com" ||
          extraAllowed.includes(origin.toLowerCase());
        const isDevOrigin =
          process.env.NODE_ENV !== "production" &&
          (host === "localhost" ||
            host === "127.0.0.1" ||
            /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host));

        if (isProdOrigin || isDevOrigin) {
          return callback(null, true);
        }
      } catch {
        // Malformed Origin header
      }

      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST"],
    credentials: true,
  },
  transports: ["websocket"],
});

app.set("io", io);

// Rate limiters to protect routes against Brute Force & Denial of Service attacks
const authLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 5, // Limit each IP to 5 requests per minute
  message: {
    error: "Too many authentication attempts. Please try again after 1 minute.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const gameplayLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 30, // Limit each IP to 30 requests per minute
  message: { error: "Too many requests. Please slow down gameplay queries." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Parsers for JSON requests and secure cookies
app.use(express.json());
app.use(cookieParser());

// Expose lightweight Health Check endpoint for automated recovery (PaaS polling)
app.get("/api/health", async (req, res) => {
  try {
    const database = await db.getDB();
    // Run query against actual database table to prevent Supabase inactivity auto-pause
    await database.get("SELECT 1 FROM players LIMIT 1");
    return res.status(200).json({ status: "healthy", database: "connected" });
  } catch (err) {
    console.error("[Health Check Failure]:", err);
    return res.status(500).json({ status: "unhealthy", error: err.message });
  }
});

// Mount authentication API (with Auth limiters on login/register routes)
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth", authRoutes);

// Mount gameplay API (apply rate limit globally to protect all question/highscore endpoints)
app.use("/api/game", gameplayLimiter);
app.use("/api/game", gameRoutes);

// Telemetry rate limiter to protect logging endpoint from DB bloat/disk exhaustion attacks
const telemetryLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 60, // Limit each IP to 60 requests per minute
  message: { error: "Too many telemetry requests. Please slow down." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Mount analytics API with telemetry limiter
app.use("/api/analytics", telemetryLimiter);
app.use("/api/analytics", analyticsRoutes);

// Serve static assets from 'public' directory
app.use(express.static("public"));

// Matchmaking and Room game states
let playerCounter = 1;
const players = {}; // socketId -> playerName
const matchmakingQueues = {}; // sport -> list of socketIds searching for a quick match
let rankedQueue = []; // list of { socketId, joinedAt, mmr, sport } searching for a ranked match
const rooms = {}; // roomId -> roomState

function getQuickQueue(sport) {
  const key = sport || DEFAULT_SPORT;
  if (!matchmakingQueues[key]) {
    matchmakingQueues[key] = [];
  }
  return matchmakingQueues[key];
}

// Helper: League Ranks by MMR Rating thresholds
function getLeagueByMMR(mmr) {
  if (mmr < 1000) return "Bronze V";
  if (mmr < 1100) return "Bronze IV";
  if (mmr < 1200) return "Bronze III";
  if (mmr < 1300) return "Bronze II";
  if (mmr < 1400) return "Bronze I";
  if (mmr < 1500) return "Silver V";
  if (mmr < 1600) return "Silver IV";
  if (mmr < 1700) return "Silver III";
  if (mmr < 1800) return "Silver II";
  if (mmr < 1900) return "Silver I";
  if (mmr < 2000) return "Gold V";
  if (mmr < 2100) return "Gold IV";
  if (mmr < 2200) return "Gold III";
  if (mmr < 2300) return "Gold II";
  return "Gold I";
}

// Helper to verify Cloudflare Turnstile token (fail-closed in production)
async function verifyTurnstile(token, ip) {
  const secretKey = process.env.TURNSTILE_SECRET_KEY;
  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      console.error("[Turnstile Error] TURNSTILE_SECRET_KEY is missing in production! Rejecting unverified guest connection.");
      return false;
    }
    // Developer-only fallback for local development
    console.warn("[Turnstile Warning] TURNSTILE_SECRET_KEY is not defined (dev mode). Skipping token verification.");
    return true;
  }

  if (typeof token !== "string" || !token.trim()) {
    return false;
  }

  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `secret=${encodeURIComponent(secretKey)}&response=${encodeURIComponent(token)}&remoteip=${encodeURIComponent(ip || "")}`
    });
    
    const outcome = await response.json();
    return outcome.success === true;
  } catch (err) {
    console.error("[Turnstile Error] Failed to contact Cloudflare verification API:", err.message);
    return false;
  }
}

// Socket.io Middleware to authenticate connection handshake (unified: Mobile Bearer/auth.token + Web cookie)
io.use(async (socket, next) => {
  const rawSport =
    (socket.handshake.auth && socket.handshake.auth.sport) !== undefined
      ? socket.handshake.auth.sport
      : socket.handshake.query && socket.handshake.query.sport;

  try {
    socket.sport = parseSport(rawSport);
  } catch {
    return next(new Error("Unsupported sport."));
  }

  const authNickname =
    (socket.handshake.auth && socket.handshake.auth.nickname) ||
    (socket.handshake.query && socket.handshake.query.nickname);
  const getGuestName = () => {
    return authNickname && authNickname.trim()
      ? authNickname.trim().substring(0, 16)
      : `Guest ${playerCounter++}`;
  };

  const turnstileToken =
    (socket.handshake.auth && socket.handshake.auth.turnstileToken) ||
    (socket.handshake.query && socket.handshake.query.turnstileToken);

  const ip = socket.handshake.headers["x-forwarded-for"] || socket.handshake.address;
  const token = extractSocketToken(socket);
  const decodedUser = verifyTokenString(token);

  if (decodedUser) {
    socket.userId = decodedUser.id;
    socket.username = decodedUser.username;
    socket.isGuest = false;
    return next();
  }

  // Fallback to Guest if no valid token provided - REQUIRES Turnstile verification!
  try {
    const isValid = await verifyTurnstile(turnstileToken, ip);
    if (!isValid) {
      return next(new Error("Security verification failed. Please refresh the page and try again."));
    }
    socket.userId = null;
    socket.username = getGuestName();
    socket.isGuest = true;
    socket.mmr = 1000;
    socket.league = "Bronze V";
    socket.wins = 0;
    socket.losses = 0;
    return next();
  } catch {
    return next(new Error("Security verification error."));
  }
});

// Helper for logging analytics events directly on the server
async function logServerEvent(
  sessionId,
  userId,
  username,
  eventType,
  eventData,
) {
  try {
    const database = await db.getDB();
    await database.run(
      `INSERT INTO analytics_events (session_id, user_id, username, event_type, event_data)
       VALUES (?, ?, ?, ?, ?)`,
      [
        sessionId || "socket_session",
        userId || null,
        username || null,
        eventType,
        eventData ? JSON.stringify(eventData) : null,
      ],
    );
  } catch (err) {
    console.error("Failed to log server analytics event:", err);
  }
}

// Background ranked matchmaking ticker (running every 3 seconds)
setInterval(() => {
  matchRankedPlayers();
}, 3000).unref();

function matchRankedPlayers() {
  const matchedIndices = new Set();
  const now = Date.now();
  const playersToBot = [];

  for (let i = 0; i < rankedQueue.length; i++) {
    if (matchedIndices.has(i)) continue;
    const p1 = rankedQueue[i];
    const socket1 = io.sockets.sockets.get(p1.socketId);
    if (!socket1) {
      matchedIndices.add(i);
      continue;
    }

    // Calculate search duration in seconds
    const searchDuration = (now - p1.joinedAt) / 1000;

    // Check if search duration exceeded 45 seconds
    if (searchDuration >= 45) {
      playersToBot.push(p1.socketId);
      matchedIndices.add(i);
      continue;
    }

    // Base tolerance is 100 MMR, expands by 20 MMR for every second in queue
    const p1Window = 100 + Math.floor(searchDuration * 20);

    let bestMatchIndex = -1;
    let bestMatchDiff = Infinity;

    for (let j = i + 1; j < rankedQueue.length; j++) {
      if (matchedIndices.has(j)) continue;
      const p2 = rankedQueue[j];
      if (p1.sport !== p2.sport) continue;
      const socket2 = io.sockets.sockets.get(p2.socketId);
      if (!socket2) {
        matchedIndices.add(j);
        continue;
      }

      const p2SearchDuration = (now - p2.joinedAt) / 1000;
      const p2Window = 100 + Math.floor(p2SearchDuration * 20);

      const mmrDiff = Math.abs(p1.mmr - p2.mmr);

      // Both players must fit in each other's expanded tolerance window
      if (mmrDiff <= p1Window && mmrDiff <= p2Window) {
        if (mmrDiff < bestMatchDiff) {
          bestMatchDiff = mmrDiff;
          bestMatchIndex = j;
        }
      }
    }

    if (bestMatchIndex !== -1) {
      matchedIndices.add(i);
      matchedIndices.add(bestMatchIndex);

      const p2 = rankedQueue[bestMatchIndex];
      createRankedRoom(p1.socketId, p2.socketId, p1.sport);
    }
  }

  // Remove matched or inactive sockets from queue
  rankedQueue = rankedQueue.filter((p, index) => {
    const socket = io.sockets.sockets.get(p.socketId);
    return !matchedIndices.has(index) && socket;
  });

  // Start Bot matches for timed-out ranked searches
  playersToBot.forEach((socketId) => {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      startBotMatch(socket, "ranked");
    }
  });
}

function createRankedRoom(p1Id, p2Id, sport = DEFAULT_SPORT) {
  const socket1 = io.sockets.sockets.get(p1Id);
  const socket2 = io.sockets.sockets.get(p2Id);

  if (socket1 && socket2) {
    const roomId = `room_ranked_${Math.random().toString(36).substring(2, 9)}`;

    socket1.join(roomId);
    socket2.join(roomId);

    socket1.activeRoom = roomId;
    socket2.activeRoom = roomId;

    rooms[roomId] = {
      id: roomId,
      sport,
      player1Id: p1Id,
      player2Id: p2Id,
      isRanked: true, // Mark room as official Ranked match
      players: {
        [p1Id]: players[p1Id],
        [p2Id]: players[p2Id],
      },
      scores: {
        [p1Id]: 0,
        [p2Id]: 0,
      },
      currentRound: {
        active: false,
        team1: null,
        team2: null,
        validPlayers: [],
        allValidAnswers: [],
      },
      pendingTeams: [],
      usedPlayerIds: new Set(),
      skipVotes: new Set(),
      rematchVotes: new Set(),
      timerSeconds: 30,
      timerInterval: null,
      lobbyTimerSeconds: 30,
      lobbyTimerInterval: null,
      consecutiveAfkRounds: 0,
    };

    const room = rooms[roomId];
    console.log(
      `[Ranked] Match formed! ${room.players[p1Id]} (${socket1.mmr || 1000} MMR) vs ${room.players[p2Id]} (${socket2.mmr || 1000} MMR) in ${roomId}`,
    );

    logServerEvent(
      socket1.sessionId,
      socket1.userId,
      socket1.username,
      "MULTIPLAYER_MATCH",
      { match_type: "ranked", role: "player1", room_id: roomId },
    );
    logServerEvent(
      socket2.sessionId,
      socket2.userId,
      socket2.username,
      "MULTIPLAYER_MATCH",
      { match_type: "ranked", role: "player2", room_id: roomId },
    );

    // Emit matchFound to both clients
    io.to(roomId).emit("matchFound", { roomId });

    // Sync initial room scoreboard & logs
    broadcastRoomPlayers(room);
    io.to(roomId).emit("chatMessage", {
      sender: "System",
      message: `🏆 Ranked Match Started! Arena: ${room.players[p1Id]} (${socket1.mmr || 1000} MMR) vs ${room.players[p2Id]} (${socket2.mmr || 1000} MMR). Select your teams to start!`,
      isSystem: true,
    });
    startLobbyTimer(room);
  }
}

io.on("connection", async (socket) => {
  // Capture sessionId passed from client
  socket.sessionId =
    (socket.handshake.auth && socket.handshake.auth.sessionId) ||
    (socket.handshake.query && socket.handshake.query.sessionId) ||
    "socket_" + socket.id;

  // Rate limiting for socket actions (Security measure: Max 10 actions per second)
  socket.actionCount = 0;
  socket.lastActionReset = Date.now();

  socket.use((packet, next) => {
    const now = Date.now();
    if (now - socket.lastActionReset > 1000) {
      socket.actionCount = 0;
      socket.lastActionReset = now;
    }
    socket.actionCount++;
    if (socket.actionCount > 10) {
      console.warn(
        `[Socket Security] Disconnecting socket ${socket.id} (${socket.username || "Guest"}) for exceeding 10 game actions per second.`,
      );
      socket.emit("error", "Rate limit exceeded. Connection terminated.");
      socket.disconnect(true);
      return;
    }
    next();
  });

  // Use verified database username (or assigned Guest name) from handshake
  players[socket.id] = socket.username;

  // Load fresh per-sport stats from user_sport_stats if they are an authenticated registered user
  if (!socket.isGuest) {
    try {
      const database = await db.getDB();
      const stats = await db.getUserSportStats(database, socket.userId, socket.sport);
      socket.mmr = stats.mmr;
      socket.league = stats.league;
      socket.wins = stats.wins;
      socket.losses = stats.losses;
    } catch (err) {
      console.error("Error loading user credentials on connect:", err);
    }
  }

  console.log(`${players[socket.id]} connected (${socket.sport}):`, socket.id);

  // Send player identity and active server status
  socket.emit("playerIdentity", {
    name: players[socket.id],
    socketId: socket.id,
    isGuest: socket.isGuest,
    mmr: socket.mmr || 1000,
    league: socket.league || "Bronze V",
    sport: socket.sport,
  });

  // Broadcast global player count update to all menu clients
  broadcastGlobalPlayers();

  // Send player and team databases for client autocomplete (strictly filtered by socket.sport)
  try {
    const allPlayers = await db.getAllPlayerNames(socket.sport);
    const allTeams = await db.getAllTeamNames(socket.sport);
    socket.emit("allPlayers", allPlayers);
    socket.emit("allTeams", allTeams);
  } catch (err) {
    console.error(
      "Error loading autocomplete database on player connect:",
      err,
    );
  }

  // Handle player name update request (only allowed for Guests)
  socket.on("setPlayerName", (name) => {
    if (!socket.isGuest) return; // Prevent registered users from changing names arbitrarily

    const trimmed = name.trim();
    if (trimmed) {
      const oldName = players[socket.id];
      players[socket.id] = trimmed;
      socket.username = trimmed; // Update temporary username
      console.log(`Player changed name: ${oldName} -> ${trimmed}`);

      // Notify the player's client of their new identity
      socket.emit("playerIdentity", {
        name: trimmed,
        socketId: socket.id,
        isGuest: true,
        mmr: 1000,
        league: "Bronze V",
      });

      // If in a room, notify the room
      if (socket.activeRoom && rooms[socket.activeRoom]) {
        const room = rooms[socket.activeRoom];
        room.players[socket.id] = trimmed;
        io.to(room.id).emit("chatMessage", {
          sender: "System",
          message: `${oldName} changed name to ${trimmed}`,
          isSystem: true,
        });
        broadcastRoomPlayers(room);
      } else {
        broadcastGlobalPlayers();
      }
    }
  });

  // --- Matchmaking Queue Sockets ---

  socket.on("joinQuickMatch", () => {
    const queue = getQuickQueue(socket.sport);
    // Avoid double queueing
    if (queue.includes(socket.id) || socket.activeRoom) return;

    queue.push(socket.id);
    console.log(`Queue [${socket.sport}]: ${players[socket.id]} joined the quick match queue.`);

    // If we have 2 players in the same sport queue, match them!
    if (queue.length >= 2) {
      const p1Id = queue.shift();
      const p2Id = queue.shift();

      const socket1 = io.sockets.sockets.get(p1Id);
      const socket2 = io.sockets.sockets.get(p2Id);

      if (socket1 && socket2) {
        if (socket1.matchmakingTimeout) {
          clearTimeout(socket1.matchmakingTimeout);
          socket1.matchmakingTimeout = null;
        }
        if (socket2.matchmakingTimeout) {
          clearTimeout(socket2.matchmakingTimeout);
          socket2.matchmakingTimeout = null;
        }

        const roomId = `room_${Math.random().toString(36).substring(2, 9)}`;

        socket1.join(roomId);
        socket2.join(roomId);

        socket1.activeRoom = roomId;
        socket2.activeRoom = roomId;

        rooms[roomId] = {
          id: roomId,
          sport: socket.sport,
          player1Id: p1Id,
          player2Id: p2Id,
          players: {
            [p1Id]: players[p1Id],
            [p2Id]: players[p2Id],
          },
          scores: {
            [p1Id]: 0,
            [p2Id]: 0,
          },
          currentRound: {
            active: false,
            team1: null,
            team2: null,
            validPlayers: [],
            allValidAnswers: [],
          },
          pendingTeams: [],
          usedPlayerIds: new Set(),
          skipVotes: new Set(),
          rematchVotes: new Set(),
          timerSeconds: 30,
          timerInterval: null,
          lobbyTimerSeconds: 30,
          lobbyTimerInterval: null,
          consecutiveAfkRounds: 0,
        };

        const room = rooms[roomId];
        console.log(
          `Arena formed [${room.sport}]: ${room.players[p1Id]} vs ${room.players[p2Id]} in ${roomId}`,
        );

        logServerEvent(
          socket1.sessionId,
          socket1.userId,
          socket1.username,
          "MULTIPLAYER_MATCH",
          { match_type: "casual", sport: room.sport, role: "player1", room_id: roomId },
        );
        logServerEvent(
          socket2.sessionId,
          socket2.userId,
          socket2.username,
          "MULTIPLAYER_MATCH",
          { match_type: "casual", sport: room.sport, role: "player2", room_id: roomId },
        );

        // Emit matchFound to both clients
        io.to(roomId).emit("matchFound", { roomId });

        // Sync initial room scoreboard & logs
        broadcastRoomPlayers(room);
        io.to(roomId).emit("chatMessage", {
          sender: "System",
          message: `🤝 Match Found! Arena formed: ${room.players[p1Id]} vs ${room.players[p2Id]}. Select your teams to start!`,
          isSystem: true,
        });
        startLobbyTimer(room);
      } else {
        // Re-queue active socket if other socket was stale
        if (socket1) queue.push(p1Id);
        if (socket2) queue.push(p2Id);
      }
    } else {
      // No match yet — set a timeout to pair with a Bot after 30 seconds of queueing
      if (socket.matchmakingTimeout) clearTimeout(socket.matchmakingTimeout);
      socket.matchmakingTimeout = setTimeout(() => {
        const sportQueue = getQuickQueue(socket.sport);
        if (sportQueue.includes(socket.id)) {
          matchmakingQueues[socket.sport] = sportQueue.filter((id) => id !== socket.id);
          startBotMatch(socket, "casual");
        }
      }, 30000);
    }
  });

  socket.on("leaveQueue", () => {
    if (socket.matchmakingTimeout) {
      clearTimeout(socket.matchmakingTimeout);
      socket.matchmakingTimeout = null;
    }
    const queue = getQuickQueue(socket.sport);
    matchmakingQueues[socket.sport] = queue.filter((id) => id !== socket.id);
    console.log(`Queue [${socket.sport}]: ${players[socket.id]} left the queue.`);
  });

  // --- Ranked Matchmaking Sockets ---
  socket.on("joinRankedMatch", () => {
    // 1. Strict Guest validation
    if (socket.isGuest) {
      socket.emit(
        "matchmakingError",
        "Guest accounts cannot join ranked matches. Please register!",
      );
      return;
    }

    // Avoid double queueing
    const alreadyQueued = rankedQueue.some((p) => p.socketId === socket.id);
    if (alreadyQueued || socket.activeRoom) return;

    rankedQueue.push({
      socketId: socket.id,
      joinedAt: Date.now(),
      mmr: socket.mmr || 1000,
      sport: socket.sport,
    });
    console.log(
      `[Ranked/${socket.sport}] Queue: ${players[socket.id]} (${socket.mmr || 1000} MMR) joined ranked matchmaking.`,
    );
    socket.emit("rankedMatchmakingStarted");
  });

  socket.on("leaveRankedQueue", () => {
    rankedQueue = rankedQueue.filter((p) => p.socketId !== socket.id);
    console.log(`[Ranked] Queue: ${players[socket.id]} left the ranked queue.`);
    socket.emit("rankedMatchmakingCancelled");
  });

  // --- Custom Lobby Sockets ---
  socket.on(
    "createCustomRoom",
    ({
      gameMode,
      regionFilter,
      difficulty,
      startingHP,
      targetScore,
      timeLimit,
    }) => {
      if (socket.activeRoom) return;

      const roomCode = Math.random().toString(36).substring(2, 7).toUpperCase();
      const roomId = `room_custom_${roomCode}`;

      socket.join(roomId);
      socket.activeRoom = roomId;

      const parsedStartingHP =
        startingHP !== undefined ? parseInt(startingHP, 10) : 5000;
      const parsedTargetScore =
        targetScore !== undefined ? parseInt(targetScore, 10) : 3;
      const parsedTimeLimit =
        timeLimit !== undefined ? parseInt(timeLimit, 10) : 30;

      rooms[roomId] = {
        id: roomId,
        sport: socket.sport,
        roomCode: roomCode,
        player1Id: socket.id,
        player2Id: null,
        isCustom: true,
        gameMode: gameMode || "classic",
        regionFilter: regionFilter || "all",
        difficulty: difficulty || "all",
        startingHP: parsedStartingHP,
        targetScore: parsedTargetScore,
        timeLimit: parsedTimeLimit,
        players: {
          [socket.id]: players[socket.id],
        },
        scores: {
          [socket.id]: gameMode === "survival" ? parsedStartingHP : 0,
        },
        currentRound: {
          active: false,
          team1: null,
          team2: null,
          validPlayers: [],
          allValidAnswers: [],
        },
        pendingTeams: [],
        usedPlayerIds: new Set(),
        skipVotes: new Set(),
        rematchVotes: new Set(),
        timerSeconds: parsedTimeLimit,
        timerInterval: null,
        lobbyTimerSeconds: 30,
        lobbyTimerInterval: null,
        consecutiveAfkRounds: 0,
      };

      console.log(
        `[Custom] Room ${roomId} created by ${players[socket.id]} with rules: Mode=${gameMode}, Region=${regionFilter}, Difficulty=${difficulty}, StartingHP=${parsedStartingHP}, TargetScore=${parsedTargetScore}, TimeLimit=${parsedTimeLimit}`,
      );
      socket.emit("customRoomCreated", {
        roomCode,
        gameMode,
        regionFilter,
        difficulty,
        startingHP: parsedStartingHP,
        targetScore: parsedTargetScore,
        timeLimit: parsedTimeLimit,
      });
    },
  );

  socket.on("joinCustomRoom", ({ roomCode }) => {
    if (socket.activeRoom) return;

    const code = roomCode.trim().toUpperCase();
    const customRoom = Object.values(rooms).find(
      (r) => r.isCustom && r.roomCode === code && r.sport === socket.sport,
    );

    if (!customRoom) {
      socket.emit(
        "matchmakingError",
        "⚠️ Invalid room code. Please check again!",
      );
      return;
    }

    if (customRoom.player2Id) {
      socket.emit("matchmakingError", "⚠️ This room is already full!");
      return;
    }

    const p1Id = customRoom.player1Id;
    const p2Id = socket.id;

    socket.join(customRoom.id);
    socket.activeRoom = customRoom.id;

    customRoom.player2Id = p2Id;
    customRoom.players[p2Id] = players[p2Id];
    customRoom.scores[p2Id] =
      customRoom.gameMode === "survival" ? customRoom.startingHP || 5000 : 0;

    console.log(
      `[Custom] Player ${players[p2Id]} joined custom room ${customRoom.id}`,
    );

    const socket1 = io.sockets.sockets.get(p1Id);
    if (socket1) {
      logServerEvent(
        socket1.sessionId,
        socket1.userId,
        socket1.username,
        "MULTIPLAYER_MATCH",
        { match_type: "custom", role: "player1", room_id: customRoom.id },
      );
    }
    logServerEvent(
      socket.sessionId,
      socket.userId,
      socket.username,
      "MULTIPLAYER_MATCH",
      { match_type: "custom", role: "player2", room_id: customRoom.id },
    );

    // Emit matchFound to both clients
    io.to(customRoom.id).emit("matchFound", {
      roomId: customRoom.id,
      isCustom: true,
      gameMode: customRoom.gameMode,
      regionFilter: customRoom.regionFilter,
      difficulty: customRoom.difficulty,
      startingHP: customRoom.startingHP,
      targetScore: customRoom.targetScore,
      timeLimit: customRoom.timeLimit,
    });

    // Sync initial room scoreboard & logs
    broadcastRoomPlayers(customRoom);
    const customSportCfg = getSport(customRoom.sport || DEFAULT_SPORT);
    const scoreUnitPlural = customSportCfg.scoreUnitPlural || "Goals";
    io.to(customRoom.id).emit("chatMessage", {
      sender: "System",
      message: `🏆 Custom Match Started! Mode: ${customRoom.gameMode === "survival" ? `Survival (${customRoom.startingHP || 5000} HP)` : `Classic (${customRoom.targetScore || 3} ${scoreUnitPlural})`}. Filter: ${
        (Array.isArray(customRoom.regionFilter) ? customRoom.regionFilter.includes("all") : customRoom.regionFilter === "all")
          ? "None"
          : (Array.isArray(customRoom.regionFilter)
              ? customRoom.regionFilter.map(r => String(r).toUpperCase()).join(", ")
              : String(customRoom.regionFilter).toUpperCase())
      }. Player Pool: ${customRoom.difficulty || "all"}.`,
      isSystem: true,
    });
    startLobbyTimer(customRoom);
  });

  // Handle active arena exit
  socket.on("leaveRoom", () => {
    handleRoomExit(socket);
  });

  // --- Gameplay Sockets (Scoped to active Room) ---

  // Handle team submission
  socket.on("submitTeam", async (team) => {
    if (!socket.activeRoom || !rooms[socket.activeRoom]) return;
    const room = rooms[socket.activeRoom];

    // Block team submission if match is already over and waiting for rematch decision
    const isMatchOver =
      room.gameMode === "survival"
        ? Object.values(room.scores).some((hp) => hp <= 0)
        : Object.values(room.scores).some((s) => s >= (room.targetScore || 3));
    if (isMatchOver) return;

    // Prevent locking if round is active, we have 2 teams locked, or user already locked in
    const alreadySubmitted = room.pendingTeams.some(
      (p) => p.socketId === socket.id,
    );

    if (
      !room.currentRound.active &&
      room.pendingTeams.length < 2 &&
      !alreadySubmitted
    ) {
      const roomSport = room.sport || DEFAULT_SPORT;
      const sportCfg = getSport(roomSport);
      let resolvedTeam = typeof team === "string" ? team.trim() : "";
      let exactTeamRow = null;

      // Exact-match sports require a verified team name or display_name before locking
      if (sportCfg.teamMatch === "exact") {
        try {
          exactTeamRow = await db.findExactTeam(resolvedTeam, roomSport);
        } catch (err) {
          console.error("Error validating exact team:", err);
        }
        if (!exactTeamRow) {
          socket.emit(
            "matchmakingError",
            `⚠️ Unknown team: "${resolvedTeam}". Please select a valid team from the list.`,
          );
          return;
        }
        resolvedTeam = exactTeamRow.name;
      }

      // Region / Conference Filter validation for Custom Rooms (driven strictly by sport config)
      if (room.isCustom && room.regionFilter) {
        const filters = Array.isArray(room.regionFilter)
          ? room.regionFilter
          : [room.regionFilter];
        const hasAll = filters.includes("all") || filters.length === 0;

        if (!hasAll) {
          try {
            const teamObj =
              exactTeamRow ||
              (await db
                .getDB()
                .then((d) =>
                  d.get(
                    "SELECT league FROM teams WHERE sport = ? AND (LOWER(TRIM(name)) = LOWER(TRIM(?)) OR LOWER(TRIM(COALESCE(display_name, ''))) = LOWER(TRIM(?)))",
                    [roomSport, resolvedTeam, resolvedTeam],
                  ),
                ));
            if (teamObj) {
              const league = teamObj.league;
              const allowedLeagues = [];
              const regionGroups = sportCfg.regionGroups || {};
              const regionLabels = sportCfg.regionLabels || {};

              filters.forEach((f) => {
                if (Array.isArray(regionGroups[f])) {
                  allowedLeagues.push(...regionGroups[f]);
                } else {
                  allowedLeagues.push(f);
                }
              });

              const isAllowed = allowedLeagues.includes(league);

              if (!isAllowed) {
                const regionNames = filters
                  .map((f) => regionLabels[f] || f)
                  .join(", ");

                socket.emit(
                  "matchmakingError",
                  `⚠️ Only teams from the selected league(s)/region(s) [${regionNames}] can be selected in this room. "${resolvedTeam}" is not allowed!`,
                );
                return;
              }
            }
          } catch (err) {
            console.error("Error validating custom room region filter:", err);
          }
        }
      }

      // Re-verify room & submission invariants after awaits to prevent concurrent double-submit races
      if (
        rooms[room.id] !== room ||
        socket.activeRoom !== room.id ||
        room.currentRound.active ||
        room.pendingTeams.length >= 2 ||
        room.pendingTeams.some((p) => p.socketId === socket.id)
      ) {
        return;
      }

      room.pendingTeams.push({
        team: resolvedTeam,
        socketId: socket.id,
        playerName: players[socket.id],
      });

      const lockedInNames = room.pendingTeams.map((p) => p.playerName);
      io.to(room.id).emit("pendingTeamsUpdated", lockedInNames);
      io.to(room.id).emit("chatMessage", {
        sender: "System",
        message: `${players[socket.id]} locked in a team!`,
        isSystem: true,
      });

      // If we now have 2 teams locked, compute matching players and start round!
      if (room.isBotMatch && room.pendingTeams.length === 1) {
        triggerBotTeamSelection(room, resolvedTeam);
      }

      if (room.pendingTeams.length === 2) {
        const team1 = room.pendingTeams[0].team;
        const team2 = room.pendingTeams[1].team;

        // Prevent selecting the exact same team
        if (team1.trim().toLowerCase() === team2.trim().toLowerCase()) {
          io.to(room.id).emit("chatMessage", {
            sender: "System",
            message: `⚠️ Both players selected the same team (${team1})! Please choose different teams and lock in again.`,
            isSystem: true,
          });
          io.to(room.id).emit("sameTeamSelected", { team: team1 });
          room.pendingTeams = [];
          io.to(room.id).emit("pendingTeamsUpdated", []);
          return;
        }

        try {
          const matches = await db.getMatchingPlayers(team1, team2, roomSport);

          let difficultyMatches = matches;
          const scoreCol = sportCfg.scoreColumn;
          const thresholds = sportCfg.customDifficultyThresholds || {};
          if (room.isCustom && room.difficulty && typeof thresholds[room.difficulty] === "number") {
            const minThreshold = thresholds[room.difficulty];
            difficultyMatches = matches.filter(
              (p) => (Number(p[scoreCol]) || 0) >= minThreshold,
            );
          }

          let filteredMatches = difficultyMatches;
          let usedPairAnswers = [];
          if (sportCfg.noRepeatPlayers && room.usedPlayerIds) {
            usedPairAnswers = difficultyMatches.filter((p) =>
              room.usedPlayerIds.has(p.id),
            );
            filteredMatches = difficultyMatches.filter(
              (p) => !room.usedPlayerIds.has(p.id),
            );
          }

          if (filteredMatches.length === 0) {
            const reason = usedPairAnswers.length > 0 ? "all_used" : "none";
            io.to(room.id).emit("noMatchingPlayers", { team1, team2, reason });

            let filterDesc = "";
            if (room.isCustom && room.difficulty === "famous")
              filterDesc = " (Famous Only)";
            if (room.isCustom && room.difficulty === "elite")
              filterDesc = " (Elite Only)";

            const emptyMsg =
              usedPairAnswers.length > 0
                ? `❌ All matching players${filterDesc} for ${team1} and ${team2} have already been used in this match. Resetting team lock...`
                : `❌ No players in our database${filterDesc} played for both ${team1} and ${team2}. Resetting team lock...`;

            io.to(room.id).emit("chatMessage", {
              sender: "System",
              message: emptyMsg,
              isSystem: true,
            });
            room.pendingTeams = [];
            io.to(room.id).emit("pendingTeamsUpdated", []);
          } else {
            clearInterval(room.lobbyTimerInterval);
            room.currentRound = {
              active: true,
              team1,
              team2,
              validPlayers: filteredMatches.map((p) => p.name.toLowerCase()),
              allValidAnswers: filteredMatches,
              usedPairAnswers,
            };

            room.skipVotes.clear(); // Clear skip votes for the new round
            io.to(room.id).emit("skipVoteUpdate", { votes: 0, required: 2 });

            io.to(room.id).emit("roundStarted", {
              team1,
              team2,
              matchCount: filteredMatches.length,
            });

            // Start countdown timer
            startRoomTimer(room);
          }
        } catch (err) {
          console.error("Error starting round:", err);
          io.to(room.id).emit("chatMessage", {
            sender: "System",
            message: "Error starting game round. Please retry.",
            isSystem: true,
          });
          room.pendingTeams = [];
          io.to(room.id).emit("pendingTeamsUpdated", []);
        }
      }
    }
  });

  socket.on("submitGuess", async (guess) => {
    if (!socket.activeRoom || !rooms[socket.activeRoom]) return;
    const room = rooms[socket.activeRoom];
    if (!room.currentRound.active) return;

    const roomSport = room.sport || DEFAULT_SPORT;
    const sportCfg = getSport(roomSport);
    const correctPlayerDetails = findMatchingAnswer(
      guess,
      room.currentRound.allValidAnswers,
    );

    if (correctPlayerDetails) {
      // Clear round timer
      clearInterval(room.timerInterval);
      if (room.botActionTimeout) {
        clearTimeout(room.botActionTimeout);
        room.botActionTimeout = null;
      }
      room.currentRound.active = false;

      if (sportCfg.noRepeatPlayers && room.usedPlayerIds && correctPlayerDetails.id != null) {
        room.usedPlayerIds.add(correctPlayerDetails.id);
      }

      logServerEvent(
        socket.sessionId,
        socket.userId,
        socket.username,
        "GUESS_SUBMIT",
        {
          game_mode: "multiplayer",
          match_type: room.isRanked
            ? "ranked"
            : room.isCustom
              ? "custom"
              : "casual",
          player_name: correctPlayerDetails ? correctPlayerDetails.name : guess,
          correct: true,
          team_a: room.currentRound.team1,
          team_b: room.currentRound.team2,
        },
      );

      let damageDealt = 0;
      let playerTier = "";

      // Update winner's score
      if (room.gameMode === "survival") {
        const loserId =
          room.player1Id === socket.id ? room.player2Id : room.player1Id;
        const playerScoreVal = correctPlayerDetails
          ? Number(correctPlayerDetails[sportCfg.scoreColumn]) || 0
          : 0;
        const playerTeamCount = correctPlayerDetails
          ? Number(correctPlayerDetails.team_count) || 0
          : 0;
        const dynamicRes = calculateDamageForSport(
          roomSport,
          playerScoreVal,
          playerTeamCount,
        );

        // Scale damage proportionally to starting HP (relative to 5000 HP baseline)
        const scaleFactor = (room.startingHP || 5000) / 5000;
        damageDealt = Math.round(dynamicRes.damage * scaleFactor);
        playerTier = dynamicRes.tier;
        room.scores[loserId] = Math.max(
          0,
          (room.scores[loserId] || room.startingHP || 5000) - damageDealt,
        );
      } else {
        room.scores[socket.id] = (room.scores[socket.id] || 0) + 1;
      }

      // Check if match is won
      const isMatchWon =
        room.gameMode === "survival"
          ? Object.values(room.scores).some((hp) => hp <= 0)
          : room.scores[socket.id] >= (room.targetScore || 3);

      let winnerName = players[socket.id];
      if (room.gameMode === "survival" && isMatchWon) {
        const p1Hp = room.scores[room.player1Id] || 0;
        const p2Hp = room.scores[room.player2Id] || 0;
        const winnerId = p1Hp > p2Hp ? room.player1Id : room.player2Id;
        winnerName = players[winnerId];
      }

      // Handle MMR and database records updates on Match End
      let matchStats = null;
      if (isMatchWon) {
        matchStats = await handleMatchEnd(room, socket);
      }

      io.to(room.id).emit("roundOver", {
        reason: "win",
        winner: winnerName,
        answer: correctPlayerDetails ? correctPlayerDetails.name : guess,
        playerDetails: correctPlayerDetails,
        allAnswers: room.currentRound.allValidAnswers,
        scores: room.scores,
        isMatchWon,
        matchStats, // Send stats to let client display MMR progress
        damageDealt,
        playerTier,
      });

      room.pendingTeams = []; // Reset for next round
      room.skipVotes.clear();
      io.to(room.id).emit("pendingTeamsUpdated", []);
      broadcastRoomPlayers(room);

      if (!isMatchWon) {
        setTimeout(() => {
          startLobbyTimer(room);
        }, 5000).unref();
      }
    } else {
      const usedMatch =
        sportCfg.noRepeatPlayers
          ? findMatchingAnswer(guess, room.currentRound.usedPairAnswers || [])
          : null;

      logServerEvent(
        socket.sessionId,
        socket.userId,
        socket.username,
        "GUESS_SUBMIT",
        {
          game_mode: "multiplayer",
          match_type: room.isRanked
            ? "ranked"
            : room.isCustom
              ? "custom"
              : "casual",
          player_name: guess,
          correct: false,
          already_used: Boolean(usedMatch),
          team_a: room.currentRound.team1,
          team_b: room.currentRound.team2,
        },
      );

      if (usedMatch) {
        socket.emit("playerAlreadyUsed", {
          guess,
          playerName: usedMatch.name,
          message: `${usedMatch.name} has already been used in this match!`,
        });
        socket.emit("chatMessage", {
          sender: "System",
          message: `⚠️ ${usedMatch.name} has already been used in this match! Choose a different player.`,
          isSystem: true,
        });
      } else {
        socket.emit("incorrectGuess", guess);
      }
    }
  });

  // Handle manual skip/reset
  socket.on("skipRound", () => {
    if (!socket.activeRoom || !rooms[socket.activeRoom]) return;
    const room = rooms[socket.activeRoom];
    if (!room.currentRound.active) return;

    if (room.isBotMatch) {
      room.skipVotes.add(socket.id);
      room.skipVotes.add(room.player2Id);
    } else {
      room.skipVotes.add(socket.id);
    }

    io.to(room.id).emit("skipVoteUpdate", {
      votes: room.skipVotes.size,
      required: 2,
    });
    io.to(room.id).emit("chatMessage", {
      sender: "System",
      message: `🗳️ ${players[socket.id]} voted to skip the round. (${room.skipVotes.size}/2)`,
      isSystem: true,
    });

    if (room.skipVotes.size >= 2) {
      clearInterval(room.timerInterval);
      if (room.botActionTimeout) {
        clearTimeout(room.botActionTimeout);
        room.botActionTimeout = null;
      }
      room.currentRound.active = false;
      const allAnswers = room.currentRound.allValidAnswers;
      room.pendingTeams = [];
      room.skipVotes.clear();

      io.to(room.id).emit("roundOver", {
        reason: "skip",
        allAnswers,
        scores: room.scores,
      });
      io.to(room.id).emit("pendingTeamsUpdated", []);
      io.to(room.id).emit("chatMessage", {
        sender: "System",
        message: "🏳️ Round was skipped by collective player vote.",
        isSystem: true,
      });

      setTimeout(() => {
        startLobbyTimer(room);
      }, 5000);
    }
  });

  // Handle player rematch requests
  socket.on("requestRematch", () => {
    if (!socket.activeRoom || !rooms[socket.activeRoom]) return;
    const room = rooms[socket.activeRoom];

    room.rematchVotes.add(socket.id);

    const voteList = Array.from(room.rematchVotes);
    io.to(room.id).emit("rematchVoteUpdate", { votes: voteList });

    // If both players agreed to rematch, reset the arena scores and start!
    if (room.isBotMatch) {
      setTimeout(() => {
        if (!rooms[room.id]) return;
        room.rematchVotes.add(room.player2Id);
        const nextVoteList = Array.from(room.rematchVotes);
        io.to(room.id).emit("rematchVoteUpdate", { votes: nextVoteList });

        for (const id in room.scores) {
          room.scores[id] =
            room.gameMode === "survival" ? room.startingHP || 5000 : 0;
        }
        room.pendingTeams = [];
        if (room.usedPlayerIds) room.usedPlayerIds.clear();
        room.skipVotes.clear();
        room.rematchVotes.clear();
        room.currentRound = {
          active: false,
          team1: null,
          team2: null,
          validPlayers: [],
          allValidAnswers: [],
          usedPairAnswers: [],
        };

        io.to(room.id).emit("rematchStarted");
        broadcastRoomPlayers(room);
        startLobbyTimer(room);
      }, 1000);
    } else if (room.rematchVotes.size === 2) {
      for (const id in room.scores) {
        room.scores[id] =
          room.gameMode === "survival" ? room.startingHP || 5000 : 0;
      }
      room.pendingTeams = [];
      if (room.usedPlayerIds) room.usedPlayerIds.clear();
      room.skipVotes.clear();
      room.rematchVotes.clear();
      room.currentRound = {
        active: false,
        team1: null,
        team2: null,
        validPlayers: [],
        allValidAnswers: [],
        usedPairAnswers: [],
      };

      io.to(room.id).emit("rematchStarted");
      broadcastRoomPlayers(room);
      startLobbyTimer(room);
    }
  });

  // Handle player disconnection
  socket.on("disconnect", () => {
    console.log(`${players[socket.id]} disconnected:`, socket.id);

    if (socket.matchmakingTimeout) {
      clearTimeout(socket.matchmakingTimeout);
      socket.matchmakingTimeout = null;
    }

    // Remove from sport matchmaking queues
    if (socket.sport && matchmakingQueues[socket.sport]) {
      matchmakingQueues[socket.sport] = matchmakingQueues[socket.sport].filter(
        (id) => id !== socket.id,
      );
    }
    rankedQueue = rankedQueue.filter((p) => p.socketId !== socket.id);

    // Remove from active room if inside one
    handleRoomExit(socket);

    // Remove from global players list
    delete players[socket.id];
    broadcastGlobalPlayers();
  });
});

// Helper: Broadcast players list inside an active room
function broadcastRoomPlayers(room) {
  const roomPlayerList = Object.entries(room.players).map(([id, name]) => ({
    id,
    name,
    score: room.scores[id] || 0,
  }));
  io.to(room.id).emit("playersUpdated", roomPlayerList);
}

// Helper: Broadcast global player counter to all menu clients
function broadcastGlobalPlayers() {
  const menuClients = Object.entries(players).map(([id, name]) => ({
    id,
    name,
    score: 0,
  }));
  io.emit("globalPlayersUpdated", menuClients);
}

// Helper: Process room exit for a client
function handleRoomExit(socket) {
  if (socket.activeRoom && rooms[socket.activeRoom]) {
    const roomId = socket.activeRoom;
    const room = rooms[roomId];

    clearInterval(room.timerInterval);
    clearInterval(room.lobbyTimerInterval);
    if (room.botActionTimeout) {
      clearTimeout(room.botActionTimeout);
      room.botActionTimeout = null;
    }

    // Notify the other matched player that their opponent left
    socket.to(roomId).emit("opponentLeft");
    socket.to(roomId).emit("rematchRejected");

    // Clean up roomId state on both sockets
    const opponentId =
      room.player1Id === socket.id ? room.player2Id : room.player1Id;
    const opponentSocket = io.sockets.sockets.get(opponentId);
    if (opponentSocket) {
      delete opponentSocket.activeRoom;
    }

    delete socket.activeRoom;
    delete rooms[roomId];
    console.log(
      `Arena destroyed: Room ${roomId} collapsed due to player leaving.`,
    );
  }
}

// Scoped Timer Helpers per Room
function startLobbyTimer(room) {
  if (!room || !rooms[room.id] || room.currentRound.active) return;
  clearInterval(room.lobbyTimerInterval);
  clearInterval(room.timerInterval);

  room.lobbyTimerSeconds = 30;
  io.to(room.id).emit("lobbyTimerUpdate", room.lobbyTimerSeconds);

  room.lobbyTimerInterval = setInterval(() => {
    if (!rooms[room.id]) {
      clearInterval(room.lobbyTimerInterval);
      return;
    }
    const isMatchOver =
      room.gameMode === "survival"
        ? Object.values(room.scores).some((hp) => hp <= 0)
        : Object.values(room.scores).some((s) => s >= (room.targetScore || 3));

    if (isMatchOver) {
      clearInterval(room.lobbyTimerInterval);
      return;
    }

    room.lobbyTimerSeconds--;
    io.to(room.id).emit("lobbyTimerUpdate", room.lobbyTimerSeconds);

    if (room.lobbyTimerSeconds <= 0) {
      clearInterval(room.lobbyTimerInterval);
      handleLobbyTimeout(room);
    }
  }, 1000);
}

async function handleLobbyTimeout(room) {
  const submittedIds = room.pendingTeams.map((p) => p.socketId);
  const p1Submitted = submittedIds.includes(room.player1Id);
  const p2Submitted = room.player2Id
    ? submittedIds.includes(room.player2Id)
    : false;

  if (p1Submitted && !p2Submitted) {
    if (room.isBotMatch) return; // Ignore lobby timeout because bot is in the process of locking in
    room.consecutiveAfkRounds = 0;

    if (room.gameMode === "survival") {
      const scaleFactor = (room.startingHP || 5000) / 5000;
      const timeoutDamage = Math.round(1000 * scaleFactor);
      room.scores[room.player2Id] = Math.max(
        0,
        (room.scores[room.player2Id] || room.startingHP || 5000) -
          timeoutDamage,
      );
    } else {
      room.scores[room.player1Id] = (room.scores[room.player1Id] || 0) + 1;
    }

    const isMatchWon =
      room.gameMode === "survival"
        ? Object.values(room.scores).some((hp) => hp <= 0)
        : room.scores[room.player1Id] >= (room.targetScore || 3);

    let matchStats = null;
    if (isMatchWon) {
      const p1Socket = io.sockets.sockets.get(room.player1Id);
      if (p1Socket) {
        matchStats = await handleMatchEnd(room, p1Socket);
      }
    }

    io.to(room.id).emit("roundOver", {
      reason: "win",
      winner: room.players[room.player1Id],
      answer: "AFK Timeout (Opponent Failed to Choose)",
      allAnswers: [],
      scores: room.scores,
      isMatchWon,
      matchStats,
    });

    io.to(room.id).emit("chatMessage", {
      sender: "System",
      message: `⏰ Team Selection Timeout! ${room.players[room.player2Id]} failed to choose a team in time, round awarded to ${room.players[room.player1Id]}!`,
      isSystem: true,
    });

    room.pendingTeams = [];
    io.to(room.id).emit("pendingTeamsUpdated", []);
    broadcastRoomPlayers(room);

    if (!isMatchWon) {
      setTimeout(() => {
        startLobbyTimer(room);
      }, 5000);
    }
  } else if (!p1Submitted && p2Submitted) {
    room.consecutiveAfkRounds = 0;

    if (room.gameMode === "survival") {
      const scaleFactor = (room.startingHP || 5000) / 5000;
      const timeoutDamage = Math.round(1000 * scaleFactor);
      room.scores[room.player1Id] = Math.max(
        0,
        (room.scores[room.player1Id] || room.startingHP || 5000) -
          timeoutDamage,
      );
    } else {
      room.scores[room.player2Id] = (room.scores[room.player2Id] || 0) + 1;
    }

    const isMatchWon =
      room.gameMode === "survival"
        ? Object.values(room.scores).some((hp) => hp <= 0)
        : room.scores[room.player2Id] >= (room.targetScore || 3);

    let matchStats = null;
    if (isMatchWon) {
      const p2Socket = io.sockets.sockets.get(room.player2Id);
      if (p2Socket) {
        matchStats = await handleMatchEnd(room, p2Socket);
      }
    }

    io.to(room.id).emit("roundOver", {
      reason: "win",
      winner: room.players[room.player2Id],
      answer: "AFK Timeout (Opponent Failed to Choose)",
      allAnswers: [],
      scores: room.scores,
      isMatchWon,
      matchStats,
    });

    io.to(room.id).emit("chatMessage", {
      sender: "System",
      message: `⏰ Team Selection Timeout! ${room.players[room.player1Id]} failed to choose a team in time, round awarded to ${room.players[room.player2Id]}!`,
      isSystem: true,
    });

    room.pendingTeams = [];
    io.to(room.id).emit("pendingTeamsUpdated", []);
    broadcastRoomPlayers(room);

    if (!isMatchWon) {
      setTimeout(() => {
        startLobbyTimer(room);
      }, 5000);
    }
  } else {
    room.consecutiveAfkRounds = (room.consecutiveAfkRounds || 0) + 1;

    io.to(room.id).emit("chatMessage", {
      sender: "System",
      message: `⏰ Team Selection Timeout! Neither player selected a team. AFK Check: ${room.consecutiveAfkRounds}/5`,
      isSystem: true,
    });

    if (room.consecutiveAfkRounds >= 5) {
      let winnerName = "Draw";
      let isMatchWon = true;

      const p1Score = room.scores[room.player1Id] || 0;
      const p2Score = room.player2Id ? room.scores[room.player2Id] || 0 : 0;

      let winnerSocket = null;

      if (p1Score > p2Score) {
        winnerName = room.players[room.player1Id];
        winnerSocket = io.sockets.sockets.get(room.player1Id);
      } else if (p2Score > p1Score && room.player2Id) {
        winnerName = room.players[room.player2Id];
        winnerSocket = io.sockets.sockets.get(room.player2Id);
      }

      let matchStats = null;
      if (winnerSocket) {
        matchStats = await handleMatchEnd(room, winnerSocket);
      }

      io.to(room.id).emit("roundOver", {
        reason: "timeout",
        winner: winnerName,
        answer: "5 Consecutive AFK Rounds (Match Over)",
        allAnswers: [],
        scores: room.scores,
        isMatchWon,
        matchStats,
      });

      io.to(room.id).emit("chatMessage", {
        sender: "System",
        message: `🏁 Match terminated due to 5 consecutive AFK rounds! Result: ${winnerName === "Draw" ? "Draw" : "Winner: " + winnerName}`,
        isSystem: true,
      });

      room.pendingTeams = [];
      io.to(room.id).emit("pendingTeamsUpdated", []);
      broadcastRoomPlayers(room);
    } else {
      io.to(room.id).emit("roundOver", {
        reason: "skip",
        answer: "No Team Selected",
        allAnswers: [],
        scores: room.scores,
        isMatchWon: false,
      });

      room.pendingTeams = [];
      io.to(room.id).emit("pendingTeamsUpdated", []);
      broadcastRoomPlayers(room);

      setTimeout(() => {
        startLobbyTimer(room);
      }, 5000);
    }
  }
}

// Scoped Timer Helpers per Room
function startRoomTimer(room) {
  clearInterval(room.timerInterval);
  room.timerSeconds = room.timeLimit || 30;
  io.to(room.id).emit("timerUpdate", room.timerSeconds);

  room.timerInterval = setInterval(() => {
    room.timerSeconds--;
    io.to(room.id).emit("timerUpdate", room.timerSeconds);

    if (room.timerSeconds <= 0) {
      clearInterval(room.timerInterval);
      endRoomRoundByTimeout(room);
    }
  }, 1000);
}

function endRoomRoundByTimeout(room) {
  room.currentRound.active = false;
  const allAnswers = room.currentRound.allValidAnswers;
  room.pendingTeams = [];
  room.skipVotes.clear();

  if (room.gameMode === "survival") {
    const scaleFactor = (room.startingHP || 5000) / 5000;
    const timeoutDamage = Math.round(500 * scaleFactor);
    room.scores[room.player1Id] = Math.max(
      0,
      (room.scores[room.player1Id] || room.startingHP || 5000) - timeoutDamage,
    );
    if (room.player2Id) {
      room.scores[room.player2Id] = Math.max(
        0,
        (room.scores[room.player2Id] || room.startingHP || 5000) -
          timeoutDamage,
      );
    }
  }

  const isMatchWon =
    room.gameMode === "survival" &&
    Object.values(room.scores).some((hp) => hp <= 0);
  let winnerName = null;
  if (isMatchWon) {
    const p1Hp = room.scores[room.player1Id] || 0;
    const p2Hp = room.scores[room.player2Id] || 0;
    if (p1Hp !== p2Hp) {
      const winnerId = p1Hp > p2Hp ? room.player1Id : room.player2Id;
      winnerName = players[winnerId];
    } else {
      winnerName = "Draw";
    }
  }

  io.to(room.id).emit("roundOver", {
    reason: "timeout",
    allAnswers,
    scores: room.scores,
    isMatchWon,
    winner: winnerName,
  });

  io.to(room.id).emit("pendingTeamsUpdated", []);
  io.to(room.id).emit("chatMessage", {
    sender: "System",
    message: "⏰ Time's up! No one guessed correctly.",
    isSystem: true,
  });

  if (!isMatchWon) {
    setTimeout(() => {
      startLobbyTimer(room);
    }, 5000);
  }
}

// Helper: Calculate and persist MMR & League Updates on Match Over
async function handleMatchEnd(room, winnerSocket) {
  const winnerId = winnerSocket.id;
  const loserId = room.player1Id === winnerId ? room.player2Id : room.player1Id;
  const loserSocket = io.sockets.sockets.get(loserId);

  let winnerUpdates = null;
  let loserUpdates = null;

  // ONLY modify and persist MMR/League if the room is an official Ranked Match!
  if (!room.isRanked) {
    console.log(
      `[Casual] Match ended in room ${room.id}. Quick matches do not affect MMR.`,
    );
    return null;
  }

  const isWinnerBot =
    typeof winnerId === "string" && winnerId.startsWith("bot_");
  const isLoserBot = typeof loserId === "string" && loserId.startsWith("bot_");

  try {
    const database = await db.getDB();
    const roomSport = room.sport || DEFAULT_SPORT;

    // 1. Update Winner (if registered and not a bot) exclusively in user_sport_stats
    if (!isWinnerBot && winnerSocket && !winnerSocket.isGuest) {
      const currentStats = await db.getUserSportStats(database, winnerSocket.userId, roomSport);
      const newMMR = currentStats.mmr + 25;
      const newLeague = getLeagueByMMR(newMMR);
      const newWins = currentStats.wins + 1;

      await database.run(
        `INSERT INTO user_sport_stats (user_id, sport, mmr, league, wins, losses)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, sport) DO UPDATE
         SET mmr = EXCLUDED.mmr,
             league = EXCLUDED.league,
             wins = EXCLUDED.wins`,
        [winnerSocket.userId, roomSport, newMMR, newLeague, newWins, currentStats.losses],
      );

      winnerSocket.mmr = newMMR;
      winnerSocket.league = newLeague;
      winnerSocket.wins = newWins;

      winnerUpdates = {
        mmrChange: "+25 MMR",
        newMMR,
        newLeague,
      };
      console.log(
        `[Ranked/${roomSport}] Winner ${winnerSocket.username} updated to ${newMMR} MMR (${newLeague})`,
      );
    }

    // 2. Update Loser (if registered and not a bot) exclusively in user_sport_stats
    if (!isLoserBot && loserSocket && !loserSocket.isGuest) {
      const currentStats = await db.getUserSportStats(database, loserSocket.userId, roomSport);
      const newMMR = Math.max(100, currentStats.mmr - 15); // Minimum floor of 100 MMR
      const newLeague = getLeagueByMMR(newMMR);
      const newLosses = currentStats.losses + 1;

      await database.run(
        `INSERT INTO user_sport_stats (user_id, sport, mmr, league, wins, losses)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, sport) DO UPDATE
         SET mmr = EXCLUDED.mmr,
             league = EXCLUDED.league,
             losses = EXCLUDED.losses`,
        [loserSocket.userId, roomSport, newMMR, newLeague, currentStats.wins, newLosses],
      );

      loserSocket.mmr = newMMR;
      loserSocket.league = newLeague;
      loserSocket.losses = newLosses;

      loserUpdates = {
        mmrChange: "-15 MMR",
        newMMR,
        newLeague,
      };
      console.log(
        `[Ranked/${roomSport}] Loser ${loserSocket.username} updated to ${newMMR} MMR (${newLeague})`,
      );
    }
  } catch (err) {
    console.error("Error updating user MMR on match end:", err);
  }

  return { winnerUpdates, loserUpdates };
}

function startBotMatch(socket, type) {
  if (socket.activeRoom) return;

  const sport = socket.sport || DEFAULT_SPORT;
  const sportCfg = getSport(sport);
  const botNames = sportCfg.botNames && sportCfg.botNames.length > 0 ? sportCfg.botNames : ["Bot Coach"];
  const botName = botNames[Math.floor(Math.random() * botNames.length)];
  const botId = `bot_${Math.random().toString(36).substring(2, 9)}`;
  const roomId = `room_bot_${Math.random().toString(36).substring(2, 9)}`;

  socket.join(roomId);
  socket.activeRoom = roomId;

  rooms[roomId] = {
    id: roomId,
    sport,
    player1Id: socket.id,
    player2Id: botId,
    isBotMatch: true,
    isRanked: type === "ranked",
    gameMode: "classic",
    startingHP: 5000,
    targetScore: 3,
    timeLimit: 30,
    players: {
      [socket.id]: players[socket.id],
      [botId]: botName,
    },
    scores: {
      [socket.id]: 0,
      [botId]: 0,
    },
    currentRound: {
      active: false,
      team1: null,
      team2: null,
      validPlayers: [],
      allValidAnswers: [],
    },
    pendingTeams: [],
    usedPlayerIds: new Set(),
    skipVotes: new Set(),
    rematchVotes: new Set(),
    timerSeconds: 30,
    timerInterval: null,
    lobbyTimerSeconds: 30,
    lobbyTimerInterval: null,
    consecutiveAfkRounds: 0,
    botActionTimeout: null,
  };

  const room = rooms[roomId];
  console.log(
    `[Bot Match] Created match for ${players[socket.id]} vs ${botName} (${type}) in ${roomId}`,
  );

  logServerEvent(
    socket.sessionId,
    socket.userId,
    socket.username,
    "MULTIPLAYER_MATCH",
    { match_type: type, role: "player1", room_id: roomId, vs_bot: true },
  );

  // Emit matchFound
  socket.emit("matchFound", { roomId });

  // Broadcast initial scoreboard
  broadcastRoomPlayers(room);
  socket.emit("chatMessage", {
    sender: "System",
    message: `🤖 Bot Match Started! You are playing against ${botName}. Select your team to start!`,
    isSystem: true,
  });
  startLobbyTimer(room);
}

async function triggerBotTeamSelection(room, userTeam) {
  setTimeout(async () => {
    if (!rooms[room.id]) return; // Room collapsed

    const roomSport = room.sport || DEFAULT_SPORT;
    const sportCfg = getSport(roomSport);
    const botTeams = sportCfg.botTeams || [];
    const cleanUserTeam = db.cleanTeamSearchParam(userTeam);
    let botTeam = botTeams.length > 0 ? botTeams[Math.floor(Math.random() * botTeams.length)] : userTeam;
    try {
      const database = await db.getDB();
      let potentialTeams;
      if (sportCfg.teamMatch === "exact") {
        potentialTeams = await database.all(
          `SELECT DISTINCT COALESCE(t2.display_name, t2.name) AS name
           FROM player_teams pt1
           JOIN players p ON pt1.player_id = p.id
           JOIN player_teams pt2 ON pt1.player_id = pt2.player_id
           JOIN teams t1 ON pt1.team_id = t1.id
           JOIN teams t2 ON pt2.team_id = t2.id
           WHERE p.sport = ?
             AND t1.sport = ?
             AND t2.sport = ?
             AND (
               unaccent(lower(trim(t1.name))) = ? OR
               unaccent(lower(trim(COALESCE(t1.display_name, '')))) = ?
             )
             AND t2.id != t1.id
           LIMIT 15`,
          [roomSport, roomSport, roomSport, cleanUserTeam, cleanUserTeam],
        );
      } else {
        potentialTeams = await database.all(
          `SELECT DISTINCT t2.name
           FROM player_teams pt1
           JOIN players p ON pt1.player_id = p.id
           JOIN player_teams pt2 ON pt1.player_id = pt2.player_id
           JOIN teams t1 ON pt1.team_id = t1.id
           JOIN teams t2 ON pt2.team_id = t2.id
           WHERE p.sport = ?
             AND t1.sport = ?
             AND t2.sport = ?
             AND (
               unaccent(lower(t1.name)) LIKE '%' || ? || '%' OR
               unaccent(lower(COALESCE(t1.display_name, ''))) LIKE '%' || ? || '%'
             )
             AND t2.id != t1.id
           LIMIT 15`,
          [roomSport, roomSport, roomSport, cleanUserTeam, cleanUserTeam],
        );
      }

      if (potentialTeams && potentialTeams.length > 0) {
        botTeam =
          potentialTeams[Math.floor(Math.random() * potentialTeams.length)]
            .name;
      }
    } catch (err) {
      console.error("Error looking up potential bot teams:", err);
    }

    room.pendingTeams.push({
      team: botTeam,
      socketId: room.player2Id,
      playerName: room.players[room.player2Id],
    });
    const lockedInNames = room.pendingTeams.map((p) => p.playerName);
    io.to(room.id).emit("pendingTeamsUpdated", lockedInNames);
    io.to(room.id).emit("chatMessage", {
      sender: "System",
      message: `${room.players[room.player2Id]} locked in a team!`,
      isSystem: true,
    });

    await startBotRound(room, userTeam, botTeam);
  }, 1200);
}

async function startBotRound(room, team1, team2) {
  try {
    const roomSport = room.sport || DEFAULT_SPORT;
    const sportCfg = getSport(roomSport);
    const matches = await db.getMatchingPlayers(team1, team2, roomSport);

    let filteredMatches = matches;
    let usedPairAnswers = [];
    if (sportCfg.noRepeatPlayers && room.usedPlayerIds) {
      usedPairAnswers = matches.filter((p) => room.usedPlayerIds.has(p.id));
      filteredMatches = matches.filter((p) => !room.usedPlayerIds.has(p.id));
    }

    if (filteredMatches.length === 0) {
      const reason = usedPairAnswers.length > 0 ? "all_used" : "none";
      io.to(room.id).emit("noMatchingPlayers", { team1, team2, reason });
      const emptyMsg =
        usedPairAnswers.length > 0
          ? `❌ All matching players for ${team1} and ${team2} have already been used in this match. Resetting team lock...`
          : `❌ No players in our database played for both ${team1} and ${team2}. Resetting team lock...`;
      io.to(room.id).emit("chatMessage", {
        sender: "System",
        message: emptyMsg,
        isSystem: true,
      });
      room.pendingTeams = [];
      io.to(room.id).emit("pendingTeamsUpdated", []);
      startLobbyTimer(room);
    } else {
      clearInterval(room.lobbyTimerInterval);
      room.currentRound = {
        active: true,
        team1,
        team2,
        validPlayers: filteredMatches.map((p) => p.name.toLowerCase()),
        allValidAnswers: filteredMatches,
        usedPairAnswers,
      };

      room.skipVotes.clear();
      io.to(room.id).emit("skipVoteUpdate", { votes: 0, required: 2 });

      io.to(room.id).emit("roundStarted", {
        team1,
        team2,
        matchCount: filteredMatches.length,
      });

      // Start countdown timer
      startRoomTimer(room);

      // Trigger bot guess decision!
      triggerBotGameplayAction(room);
    }
  } catch (err) {
    console.error("Error starting bot round:", err);
    room.pendingTeams = [];
    io.to(room.id).emit("pendingTeamsUpdated", []);
    startLobbyTimer(room);
  }
}

function triggerBotGameplayAction(room) {
  if (room.botActionTimeout) {
    clearTimeout(room.botActionTimeout);
  }

  // Bot makes a guess with a 65% success probability
  const willGuess = Math.random() < 0.65;
  if (!willGuess) return;

  // Delay between 8 and 20 seconds
  const delay = 8000 + Math.floor(Math.random() * 12000);

  room.botActionTimeout = setTimeout(() => {
    if (!rooms[room.id] || !room.currentRound.active) return;

    const validNames = room.currentRound.validPlayers;
    if (validNames.length === 0) return;
    const botGuess = validNames[Math.floor(Math.random() * validNames.length)];

    executeBotGuess(room, botGuess);
  }, delay);
}

async function executeBotGuess(room, guess) {
  if (!room.currentRound.active) return;

  const roomSport = room.sport || DEFAULT_SPORT;
  const sportCfg = getSport(roomSport);
  const correctPlayerDetails = findMatchingAnswer(
    guess,
    room.currentRound.allValidAnswers,
  );

  if (correctPlayerDetails) {
    clearInterval(room.timerInterval);
    room.currentRound.active = false;

    if (sportCfg.noRepeatPlayers && room.usedPlayerIds && correctPlayerDetails.id != null) {
      room.usedPlayerIds.add(correctPlayerDetails.id);
    }

    const botId = room.player2Id;
    room.scores[botId] = (room.scores[botId] || 0) + 1;

    const isMatchWon = room.scores[botId] >= (room.targetScore || 3);
    const winnerName = room.players[botId];

    let matchStats = null;
    if (isMatchWon) {
      matchStats = await handleMatchEnd(room, {
        id: botId,
        username: winnerName,
      });
    }

    io.to(room.id).emit("roundOver", {
      reason: "win",
      winner: winnerName,
      answer: correctPlayerDetails.name,
      playerDetails: correctPlayerDetails,
      allAnswers: room.currentRound.allValidAnswers,
      scores: room.scores,
      isMatchWon,
      matchStats,
      damageDealt: 0,
      playerTier: "",
    });

    room.pendingTeams = [];
    room.skipVotes.clear();
    io.to(room.id).emit("pendingTeamsUpdated", []);
    broadcastRoomPlayers(room);

    if (!isMatchWon) {
      setTimeout(() => {
        startLobbyTimer(room);
      }, 5000);
    }
  }
}

// Standalone public legal pages required by Apple App Store & Google Play Console
const SUPPORT_EMAIL = String(process.env.SUPPORT_EMAIL || "support@crossteamclash.com")
  .replace(/[<>&"']/g, "");

function renderLegalPage(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — CrossTeam Clash</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0a0f0d; color: #e2e8f0; line-height: 1.65; }
    .wrap { max-width: 760px; margin: 0 auto; padding: 36px 20px 64px; }
    h1 { color: #10b981; font-size: 28px; margin-bottom: 4px; }
    h2 { color: #fbbf24; font-size: 18px; margin-top: 28px; }
    a { color: #38bdf8; }
    .meta { color: #94a3b8; font-size: 13px; margin-bottom: 24px; }
    .card { background: #121e17; border: 1px solid #1e3527; border-radius: 16px; padding: 24px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>${title}</h1>
      <p class="meta">CrossTeam Clash · Last updated: December 2026</p>
      ${bodyHtml}
      <p style="margin-top:32px;font-size:13px;color:#94a3b8;"><a href="/">← Return to CrossTeam Clash</a></p>
    </div>
  </div>
</body>
</html>`;
}

app.get("/privacy", (req, res) => {
  res.type("html").send(
    renderLegalPage(
      "Privacy Policy",
      `<p>CrossTeam Clash respects your privacy. This policy explains what data we collect and how we use it across our web and mobile (iOS &amp; Android) apps.</p>
      <h2>1. Data We Collect</h2>
      <ul>
        <li><strong>Account Data:</strong> Username, optional email address (for OTP verification and password recovery), encrypted password hash (bcrypt), or third-party authentication identifiers (Google / Sign in with Apple).</li>
        <li><strong>Gameplay Data:</strong> Match results, MMR rating, league rank, XP/level, high scores, and Daily Challenge completion dates.</li>
        <li><strong>Advertising &amp; Consent (Mobile):</strong> On mobile builds, Google AdMob may process device identifiers subject to your iOS App Tracking Transparency (ATT) and GDPR/UMP consent choices.</li>
      </ul>
      <h2>2. How We Use Data</h2>
      <p>We use your data strictly to authenticate your account, operate real-time 1v1 matchmaking and leaderboards, sync Daily Challenge progress across devices, and keep the service free via non-intrusive ads.</p>
      <h2>3. Account Deletion</h2>
      <p>You can permanently delete your account and all associated data at any time directly inside the app via <strong>Profile → Delete Account Permanently</strong>, or by emailing <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
      <h2>4. Contact</h2>
      <p>For privacy inquiries or data deletion requests, contact <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>`
    )
  );
});

app.get("/terms", (req, res) => {
  res.type("html").send(
    renderLegalPage(
      "Terms of Service",
      `<p>By accessing or playing CrossTeam Clash on web or mobile, you agree to these Terms of Service.</p>
      <h2>1. Fair Play</h2>
      <p>Automated bots, exploiting bugs, or attempting to tamper with scores, XP, or matchmaking is prohibited and may result in account suspension or removal from leaderboards.</p>
      <h2>2. Accounts &amp; Content</h2>
      <p>Please choose respectful usernames. Football club and player career data is provided for trivia and entertainment purposes only; CrossTeam Clash is an independent trivia game not affiliated with any league, club, or player.</p>
      <h2>3. Service Availability</h2>
      <p>CrossTeam Clash is provided "as is" without warranties of uninterrupted uptime. We may update game rules, features, or rankings to maintain fair competition.</p>
      <h2>4. Contact</h2>
      <p>Questions about these terms? Reach us at <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>`
    )
  );
});

// Catch-all wildcard route for SPA client-side routing (React Router fallback)
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Global Express error handler (handles malformed JSON payloads and prevents stack trace leaks)
app.use((err, req, res, next) => {
  if (err && (err.type === "entity.parse.failed" || (err instanceof SyntaxError && err.status === 400))) {
    return res.status(400).json({ error: "Invalid JSON payload." });
  }
  console.error("[Express Error]:", err);
  return res.status(500).json({ error: "Internal server error." });
});

// Last-resort safety nets so an unexpected async rejection never silently terminates live rooms
process.on("unhandledRejection", (reason) => {
  console.error("[Process] Unhandled Promise Rejection:", reason);
});

process.on("uncaughtException", (err) => {
  console.error("[Process] Uncaught Exception:", err);
});

if (process.env.NODE_ENV === "production" && !process.env.TURNSTILE_SECRET_KEY) {
  console.error("[Config Warning] TURNSTILE_SECRET_KEY is not set in production. Guest WebSocket connections will be blocked (fail-closed).");
}

// Start HTTP server ONLY after database & runtime migrations succeed
const PORT = process.env.PORT || 3000;

async function startServer({ port = PORT, warmup = true } = {}) {
  await db.getDB();
  await db.initRuntimeTables();
  console.log("Database & runtime tables initialized successfully.");

  if (warmup) {
    gameRoutes.warmupQuestionPools();
  }

  return new Promise((resolve) => {
    server.listen(port, () => {
      const addr = server.address();
      const listeningPort = typeof addr === "object" && addr ? addr.port : port;
      console.log(`Server listening on http://localhost:${listeningPort}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error("Failed to initialize database:", err);
    process.exit(1);
  });
}

module.exports = { app, server, io, startServer };

