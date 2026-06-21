import React from 'react';
import { LogOut } from 'lucide-react';
import GameBoard from '../components/arena/GameBoard';
import Lobby from '../components/arena/Lobby';
import Scoreboard from '../components/arena/Scoreboard';
import GameLogs from '../components/arena/GameLogs';

export default function GameArena({
  gameState,
  timerSeconds,
  allPlayers,
  onSubmitGuess,
  onSkipRound,
  roundResult,
  selfSocketId,
  skipVotes,
  allTeams,
  pendingTeams,
  selfName,
  onSubmitTeam,
  onSetName,
  isSelfLocked,
  players,
  logs,
  onLeaveArena,
  isCustomRoom,
  customSettings,
  lobbyTimerSeconds
}) {
  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 pt-4 pb-12 sm:px-6 sm:pt-6 sm:pb-16 lg:px-8 lg:pt-8 lg:pb-24 flex flex-col gap-6 relative z-20">
      {/* Active Session Header Actions */}
      <div className="w-full flex justify-between items-center bg-brand-dark/40 border border-brand-border/30 rounded-2xl p-4 animate-fade-in">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-brand-primary animate-pulse" />
          <div>
            <p className="text-xs font-black uppercase text-brand-light">Active Arena Session</p>
            <p className="text-[10px] uppercase font-bold text-brand-textMuted mt-0.5 animate-pulse">
              {isCustomRoom 
                ? `Custom Room (${customSettings?.gameMode === 'survival' ? `Survival - ${customSettings?.startingHP || 5000} HP` : `Classic - ${customSettings?.targetScore || 3} Points`})` 
                : 'Quick Match Arena'}
            </p>
          </div>
        </div>
        
        <button
          onClick={onLeaveArena}
          className="flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 font-black uppercase tracking-wider border border-rose-500/25 bg-rose-500/5 hover:bg-rose-500/10 px-4 py-2.5 rounded-xl transition-all active:scale-95 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Exit Arena</span>
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 w-full">
        {/* Core Gameboard Area */}
        <div className="flex-1 flex flex-col items-center justify-center gap-6 relative z-20">
          {gameState.active ? (
            <GameBoard
              team1={gameState.team1}
              team2={gameState.team2}
              matchCount={gameState.matchCount}
              timerSeconds={timerSeconds}
              allPlayers={allPlayers}
              onSubmitGuess={onSubmitGuess}
              onSkipRound={onSkipRound}
              roundResult={roundResult}
              selfSocketId={selfSocketId}
              skipVotes={skipVotes}
              isCustomRoom={isCustomRoom}
              customSettings={customSettings}
              players={players}
            />
          ) : (
            <Lobby
              allTeams={allTeams}
              pendingTeams={pendingTeams}
              selfName={selfName}
              selfSocketId={selfSocketId}
              onSubmitTeam={onSubmitTeam}
              onSetName={onSetName}
              isSelfLocked={isSelfLocked}
              lobbyTimerSeconds={lobbyTimerSeconds}
              customSettings={customSettings}
            />
          )}
        </div>

        {/* Side Panel: Scoreboard & Real-Time Log Feeds */}
        <div className="flex flex-col sm:flex-row lg:flex-col gap-6 w-full lg:w-80 h-full lg:h-[calc(100vh-210px)] sticky lg:top-24 relative z-10">
          <Scoreboard 
            players={players} 
            selfSocketId={selfSocketId} 
            isCustomRoom={isCustomRoom}
            customSettings={customSettings}
          />
          <GameLogs logs={logs} />
        </div>
      </div>
    </main>
  );
}
