import React from 'react';
import { Trophy, Users, User } from 'lucide-react';

export default function Scoreboard({ players, selfSocketId, isCustomRoom, customSettings }) {
  // Sort players by score descending
  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);
  const highestScore = sortedPlayers.length > 0 ? sortedPlayers[0].score : 0;

  return (
    <div className="glass-panel p-6 rounded-2xl w-full lg:w-80 flex flex-col gap-4 animate-scale-in">
      <div className="flex items-center gap-2 border-b border-brand-border pb-3">
        <Users className="text-brand-primary w-5 h-5" />
        <h2 className="font-semibold text-lg">Competitors</h2>
      </div>

      <div className="flex flex-col gap-2.5 max-h-[300px] overflow-y-auto pr-1">
        {sortedPlayers.length === 0 ? (
          <p className="text-brand-textMuted text-sm text-center py-4">No other players connected.</p>
        ) : (
          sortedPlayers.map((player, index) => {
            const isSelf = player.id === selfSocketId;
            const isLeader = player.score > 0 && player.score === highestScore;

            return (
              <div
                key={player.id}
                className={`flex items-center justify-between p-3 rounded-xl border transition-all ${
                  isSelf
                    ? 'bg-brand-primary/10 border-brand-primary/30 shadow-[0_0_15px_rgba(99,102,241,0.05)]'
                    : 'bg-brand-card/50 border-brand-border/50 hover:border-brand-border'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`p-2 rounded-lg ${isSelf ? 'bg-brand-primary/20 text-brand-primary' : 'bg-brand-border/40 text-brand-textMuted'}`}>
                    <User className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className={`font-medium text-sm truncate ${isSelf ? 'text-brand-primary font-bold' : ''}`}>
                      {player.name} {isSelf && <span className="text-[10px] bg-brand-primary text-white px-1.5 py-0.5 rounded font-normal ml-1">You</span>}
                    </p>
                    <p className="text-[10px] text-brand-textMuted truncate">ID: {player.id.substring(0, 6)}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`text-base font-bold px-2 py-0.5 rounded-lg ${isLeader ? 'text-amber-400 font-extrabold' : 'text-brand-light'}`}>
                    {isCustomRoom && customSettings?.gameMode === 'survival' ? `${player.score} HP` : `${player.score} pts`}
                  </span>
                  {isLeader && (
                    <Trophy className="w-4 h-4 text-amber-400 fill-amber-400/20 animate-bounce" />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
