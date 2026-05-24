const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const db = require('./db/db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Serve static assets from 'public' directory
app.use(express.static('public'));

// Matchmaking and Room game states
let playerCounter = 1;
const players = {};          // socketId -> playerName
let matchmakingQueue = [];   // list of socketIds searching for a match
const rooms = {};            // roomId -> roomState

// Initialize Database connection on start
db.getDB()
  .then(() => console.log("Database initialized successfully."))
  .catch(err => console.error("Failed to initialize database:", err));

io.on('connection', async (socket) => {
  // Give player a default name
  const defaultName = `Player ${playerCounter++}`;
  players[socket.id] = defaultName;
  console.log(`${players[socket.id]} connected:`, socket.id);

  // Send player identity and active server status
  socket.emit('playerIdentity', { name: players[socket.id], socketId: socket.id });

  // Broadcast global player count update to all menu clients
  broadcastGlobalPlayers();

  // Send player and team databases for client autocomplete
  try {
    const allPlayers = await db.getAllPlayerNames();
    const allTeams = await db.getAllTeamNames();
    socket.emit('allPlayers', allPlayers);
    socket.emit('allTeams', allTeams);
  } catch (err) {
    console.error("Error loading autocomplete database on player connect:", err);
  }

  // Handle player name update request
  socket.on('setPlayerName', (name) => {
    const trimmed = name.trim();
    if (trimmed) {
      const oldName = players[socket.id];
      players[socket.id] = trimmed;
      console.log(`Player changed name: ${oldName} -> ${trimmed}`);
      
      // Notify the player's client of their new identity
      socket.emit('playerIdentity', { name: trimmed, socketId: socket.id });
      
      // If in a room, notify the room
      if (socket.activeRoom && rooms[socket.activeRoom]) {
        const room = rooms[socket.activeRoom];
        room.players[socket.id] = trimmed;
        io.to(room.id).emit('chatMessage', { sender: 'System', message: `${oldName} changed name to ${trimmed}`, isSystem: true });
        broadcastRoomPlayers(room);
      } else {
        broadcastGlobalPlayers();
      }
    }
  });

  // --- Matchmaking Queue Sockets ---
  
  socket.on('joinQuickMatch', () => {
    // Avoid double queueing
    if (matchmakingQueue.includes(socket.id) || socket.activeRoom) return;

    matchmakingQueue.push(socket.id);
    console.log(`Queue: ${players[socket.id]} joined the quick match queue.`);

    // If we have 2 players in the queue, match them!
    if (matchmakingQueue.length >= 2) {
      const p1Id = matchmakingQueue.shift();
      const p2Id = matchmakingQueue.shift();

      const socket1 = io.sockets.sockets.get(p1Id);
      const socket2 = io.sockets.sockets.get(p2Id);

      if (socket1 && socket2) {
        const roomId = `room_${Math.random().toString(36).substring(2, 9)}`;
        
        socket1.join(roomId);
        socket2.join(roomId);

        socket1.activeRoom = roomId;
        socket2.activeRoom = roomId;

        rooms[roomId] = {
          id: roomId,
          player1Id: p1Id,
          player2Id: p2Id,
          players: {
            [p1Id]: players[p1Id],
            [p2Id]: players[p2Id]
          },
          scores: {
            [p1Id]: 0,
            [p2Id]: 0
          },
          currentRound: {
            active: false,
            team1: null,
            team2: null,
            validPlayers: [],
            allValidAnswers: []
          },
          pendingTeams: [],
          skipVotes: new Set(),
          rematchVotes: new Set(),
          timerSeconds: 30,
          timerInterval: null
        };

        const room = rooms[roomId];
        console.log(`Arena formed: ${room.players[p1Id]} vs ${room.players[p2Id]} in ${roomId}`);

        // Emit matchFound to both clients
        io.to(roomId).emit('matchFound', { roomId });

        // Sync initial room scoreboard & logs
        broadcastRoomPlayers(room);
        io.to(roomId).emit('chatMessage', { sender: 'System', message: `🤝 Match Found! Arena formed: ${room.players[p1Id]} vs ${room.players[p2Id]}. Select your teams to start!`, isSystem: true });
      } else {
        // Re-queue active socket if other socket was stale
        if (socket1) matchmakingQueue.push(p1Id);
        if (socket2) matchmakingQueue.push(p2Id);
      }
    }
  });

  socket.on('leaveQueue', () => {
    matchmakingQueue = matchmakingQueue.filter(id => id !== socket.id);
    console.log(`Queue: ${players[socket.id]} left the queue.`);
  });

  // Handle active arena exit
  socket.on('leaveRoom', () => {
    handleRoomExit(socket);
  });

  // --- Gameplay Sockets (Scoped to active Room) ---

  // Handle team submission
  socket.on('submitTeam', async (team) => {
    if (!socket.activeRoom || !rooms[socket.activeRoom]) return;
    const room = rooms[socket.activeRoom];

    // Block team submission if match is already over and waiting for rematch decision
    const isMatchOver = Object.values(room.scores).some(s => s >= 3);
    if (isMatchOver) return;

    // Prevent locking if round is active, we have 2 teams locked, or user already locked in
    const alreadySubmitted = room.pendingTeams.some(p => p.socketId === socket.id);

    if (!room.currentRound.active && room.pendingTeams.length < 2 && !alreadySubmitted) {
      room.pendingTeams.push({ team, socketId: socket.id, playerName: players[socket.id] });
      
      const lockedInNames = room.pendingTeams.map(p => p.playerName);
      io.to(room.id).emit('pendingTeamsUpdated', lockedInNames);
      io.to(room.id).emit('chatMessage', { sender: 'System', message: `${players[socket.id]} locked in a team!`, isSystem: true });

      // If we now have 2 teams locked, compute matching players and start round!
      if (room.pendingTeams.length === 2) {
        const team1 = room.pendingTeams[0].team;
        const team2 = room.pendingTeams[1].team;

        // Prevent selecting the exact same team
        if (team1.trim().toLowerCase() === team2.trim().toLowerCase()) {
          io.to(room.id).emit('chatMessage', { 
            sender: 'System', 
            message: `⚠️ İkiniz de aynı takımı (${team1}) seçtiniz! Lütfen farklı takımlar belirleyip tekrar kilitleyin.`, 
            isSystem: true 
          });
          io.to(room.id).emit('sameTeamSelected', { team: team1 });
          room.pendingTeams = [];
          io.to(room.id).emit('pendingTeamsUpdated', []);
          return;
        }
        
        try {
          const matches = await db.getMatchingPlayers(team1, team2);
          
          if (matches.length === 0) {
            io.to(room.id).emit('noMatchingPlayers', { team1, team2 });
            io.to(room.id).emit('chatMessage', { 
              sender: 'System', 
              message: `❌ No players in our database played for both ${team1} and ${team2}. Resetting team lock...`, 
              isSystem: true 
            });
            room.pendingTeams = [];
            io.to(room.id).emit('pendingTeamsUpdated', []);
          } else {
            room.currentRound = {
              active: true,
              team1,
              team2,
              validPlayers: matches.map(p => p.name.toLowerCase()),
              allValidAnswers: matches
            };
            
            room.skipVotes.clear(); // Clear skip votes for the new round
            io.to(room.id).emit('skipVoteUpdate', { votes: 0, required: 2 });

            io.to(room.id).emit('roundStarted', { 
              team1, 
              team2, 
              matchCount: matches.length 
            });

            // Start countdown timer
            startRoomTimer(room);
          }
        } catch (err) {
          console.error("Error starting round:", err);
          io.to(room.id).emit('chatMessage', { sender: 'System', message: "Error starting game round. Please retry.", isSystem: true });
          room.pendingTeams = [];
          io.to(room.id).emit('pendingTeamsUpdated', []);
        }
      }
    }
  });

  // Handle player guess submission
  socket.on('submitGuess', (guess) => {
    if (!socket.activeRoom || !rooms[socket.activeRoom]) return;
    const room = rooms[socket.activeRoom];
    if (!room.currentRound.active) return;
    
    const formattedGuess = guess.toLowerCase().trim();
    if (room.currentRound.validPlayers.includes(formattedGuess)) {
      // Clear round timer
      clearInterval(room.timerInterval);
      room.currentRound.active = false;
      
      // Update winner's score
      room.scores[socket.id] = (room.scores[socket.id] || 0) + 1;
      
      // Find matching player details
      const correctPlayerDetails = room.currentRound.allValidAnswers.find(p => p.name.toLowerCase() === formattedGuess);
      
      // Check if match is won (first to 3 wins!)
      const isMatchWon = room.scores[socket.id] >= 3;
      const winnerName = players[socket.id];

      io.to(room.id).emit('roundOver', {
        reason: "win",
        winner: winnerName,
        answer: correctPlayerDetails ? correctPlayerDetails.name : guess,
        playerDetails: correctPlayerDetails,
        allAnswers: room.currentRound.allValidAnswers,
        scores: room.scores,
        isMatchWon
      });

      room.pendingTeams = []; // Reset for next round
      room.skipVotes.clear();
      io.to(room.id).emit('pendingTeamsUpdated', []);
      broadcastRoomPlayers(room);
    } else {
      socket.emit('incorrectGuess', guess);
    }
  });

  // Handle manual skip/reset
  socket.on('skipRound', () => {
    if (!socket.activeRoom || !rooms[socket.activeRoom]) return;
    const room = rooms[socket.activeRoom];
    if (!room.currentRound.active) return;

    room.skipVotes.add(socket.id);
    
    io.to(room.id).emit('skipVoteUpdate', { votes: room.skipVotes.size, required: 2 });
    io.to(room.id).emit('chatMessage', { 
      sender: 'System', 
      message: `🗳️ ${players[socket.id]} voted to skip the round. (${room.skipVotes.size}/2)`, 
      isSystem: true 
    });

    if (room.skipVotes.size >= 2) {
      clearInterval(room.timerInterval);
      room.currentRound.active = false;
      const allAnswers = room.currentRound.allValidAnswers;
      room.pendingTeams = [];
      room.skipVotes.clear();
      
      io.to(room.id).emit('roundOver', {
        reason: "skip",
        allAnswers,
        scores: room.scores
      });
      io.to(room.id).emit('pendingTeamsUpdated', []);
      io.to(room.id).emit('chatMessage', { sender: 'System', message: "🏳️ Round was skipped by collective player vote.", isSystem: true });
    }
  });

  // Handle player rematch requests
  socket.on('requestRematch', () => {
    if (!socket.activeRoom || !rooms[socket.activeRoom]) return;
    const room = rooms[socket.activeRoom];

    room.rematchVotes.add(socket.id);
    
    const voteList = Array.from(room.rematchVotes);
    io.to(room.id).emit('rematchVoteUpdate', { votes: voteList });

    // If both players agreed to rematch, reset the arena scores and start!
    if (room.rematchVotes.size === 2) {
      for (const id in room.scores) {
        room.scores[id] = 0;
      }
      room.pendingTeams = [];
      room.skipVotes.clear();
      room.rematchVotes.clear();
      room.currentRound = {
        active: false,
        team1: null,
        team2: null,
        validPlayers: [],
        allValidAnswers: []
      };

      io.to(room.id).emit('rematchStarted');
      broadcastRoomPlayers(room);
    }
  });

  // Handle player disconnection
  socket.on('disconnect', () => {
    console.log(`${players[socket.id]} disconnected:`, socket.id);
    
    // Remove from matchmaking queue
    matchmakingQueue = matchmakingQueue.filter(id => id !== socket.id);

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
    score: room.scores[id] || 0
  }));
  io.to(room.id).emit('playersUpdated', roomPlayerList);
}

// Helper: Broadcast global player counter to all menu clients
function broadcastGlobalPlayers() {
  const menuClients = Object.entries(players).map(([id, name]) => ({ id, name, score: 0 }));
  io.emit('playersUpdated', menuClients);
}

// Helper: Process room exit for a client
function handleRoomExit(socket) {
  if (socket.activeRoom && rooms[socket.activeRoom]) {
    const roomId = socket.activeRoom;
    const room = rooms[roomId];

    clearInterval(room.timerInterval);
    
    // Notify the other matched player that their opponent left
    socket.to(roomId).emit('opponentLeft');
    socket.to(roomId).emit('rematchRejected');

    // Clean up roomId state on both sockets
    const opponentId = room.player1Id === socket.id ? room.player2Id : room.player1Id;
    const opponentSocket = io.sockets.sockets.get(opponentId);
    if (opponentSocket) {
      delete opponentSocket.activeRoom;
    }

    delete socket.activeRoom;
    delete rooms[roomId];
    console.log(`Arena destroyed: Room ${roomId} collapsed due to player leaving.`);
  }
}

// Scoped Timer Helpers per Room
function startRoomTimer(room) {
  clearInterval(room.timerInterval);
  room.timerSeconds = 30;
  io.to(room.id).emit('timerUpdate', room.timerSeconds);
  
  room.timerInterval = setInterval(() => {
    room.timerSeconds--;
    io.to(room.id).emit('timerUpdate', room.timerSeconds);
    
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
  
  io.to(room.id).emit('roundOver', {
    reason: "timeout",
    allAnswers,
    scores: room.scores
  });
  
  io.to(room.id).emit('pendingTeamsUpdated', []);
  io.to(room.id).emit('chatMessage', { sender: 'System', message: "⏰ Time's up! No one guessed correctly.", isSystem: true });
}

// Start HTTP server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
