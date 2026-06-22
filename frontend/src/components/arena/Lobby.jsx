import React, { useState, useEffect, useRef } from 'react';
import { Shield, Sparkles, Send, CheckCircle2, Loader2, Edit3 } from 'lucide-react';
import { fuzzySearch } from '../../utils/fuzzy';

export default function Lobby({
  allTeams,
  pendingTeams,
  selfName,
  selfSocketId,
  onSubmitTeam,
  onSetName,
  isSelfLocked,
  lobbyTimerSeconds = 30,
  customSettings
}) {
  const [nameInput, setNameInput] = useState(selfName);
  const [isEditingName, setIsEditingName] = useState(false);
  const [teamInput, setTeamInput] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [allowedTeams, setAllowedTeams] = useState([]);

  const autocompleteRef = useRef(null);

  // Sync initial name
  useEffect(() => {
    setNameInput(selfName);
  }, [selfName]);

  // Sync and filter allowed teams based on custom region filters
  useEffect(() => {
    if (!allTeams || allTeams.length === 0) {
      setAllowedTeams([]);
      return;
    }

    const isObjectList = typeof allTeams[0] === 'object';
    const filters = customSettings?.regionFilter;
    const hasActiveFilter = filters && filters.length > 0 && !filters.includes('all');

    let list = [];
    if (hasActiveFilter) {
      const allowedLeagues = [];
      filters.forEach(f => {
        if (f === 'europe') {
          allowedLeagues.push("English Premier League", "Spanish La Liga", "Italian Serie A", "German Bundesliga", "French Ligue 1", "Dutch Eredivisie", "Portuguese Primeira Liga", "Turkish Süper Lig");
        } else if (f === 'asia') {
          allowedLeagues.push("Saudi Pro League");
        } else if (f === 'americas') {
          allowedLeagues.push("Major League Soccer (MLS)");
        } else {
          allowedLeagues.push(f);
        }
      });

      list = allTeams
        .filter(t => {
          const league = isObjectList ? t.league : '';
          return allowedLeagues.includes(league);
        })
        .map(t => isObjectList ? t.name : t);
    } else {
      list = allTeams.map(t => isObjectList ? t.name : t);
    }

    setAllowedTeams(list);
  }, [allTeams, customSettings]);

  // Handle outside clicks to close autocomplete
  useEffect(() => {
    function handleClickOutside(event) {
      if (autocompleteRef.current && !autocompleteRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Update suggestions on input change
  const handleTeamChange = (e) => {
    const val = e.target.value;
    setTeamInput(val);
    if (val.trim()) {
      const filtered = fuzzySearch(val, allowedTeams, 6);
      setSuggestions(filtered);
      setShowSuggestions(true);
      setActiveSuggestionIndex(-1);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  // Keyboard navigation inside suggestions
  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeSuggestionIndex >= 0 && activeSuggestionIndex < suggestions.length) {
        selectSuggestion(suggestions[activeSuggestionIndex]);
      } else {
        handleTeamSubmit();
      }
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  const selectSuggestion = (team) => {
    setTeamInput(team);
    setSuggestions([]);
    setShowSuggestions(false);
  };

  const handleNameSubmit = (e) => {
    e.preventDefault();
    if (nameInput.trim()) {
      onSetName(nameInput.trim());
      setIsEditingName(false);
    }
  };

  const handleTeamSubmit = () => {
    const val = teamInput.trim();
    // Validate if it is a valid team from the database list
    const validTeam = allowedTeams.find(t => t.toLowerCase() === val.toLowerCase());
    if (validTeam) {
      onSubmitTeam(validTeam);
      setTeamInput('');
    } else {
      alert("Please select a valid football team from the autocomplete dropdown suggestions list.");
    }
  };

  return (
    <div className="glass-panel p-8 rounded-3xl max-w-2xl w-full flex flex-col gap-8 animate-fade-in shadow-2xl">
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 border-b border-brand-border/40 pb-5">
        <div className="flex items-center gap-3 justify-center sm:justify-start">
          <div className="p-3 bg-brand-primary/10 rounded-2xl text-brand-primary animate-pulse-slow">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Round Setup</h2>
            <p className="text-brand-textMuted text-sm">Lock in your team and prepare for the race!</p>
          </div>
        </div>
        <div className={`flex items-center gap-2 border px-4 py-2 rounded-2xl font-black text-sm transition-all duration-300 ${
          lobbyTimerSeconds <= 10
            ? "text-rose-500 border-rose-500/30 bg-rose-500/10 animate-bounce"
            : lobbyTimerSeconds <= 20
              ? "text-amber-500 border-amber-500/30 bg-amber-500/10 animate-pulse"
              : "text-emerald-500 border-emerald-500/30 bg-emerald-500/10"
        }`}>
          <span className="w-2 h-2 rounded-full bg-current animate-ping" />
          <span>{lobbyTimerSeconds}s Remaining</span>
        </div>
      </div>

      {customSettings && (
        <div className="bg-brand-dark/45 border border-brand-border/55 rounded-2xl p-4 flex flex-col gap-3">
          <p className="text-[10px] uppercase font-black tracking-widest text-brand-secondary">
            ⚙️ Room Settings & Restrictions
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="flex flex-col gap-0.5 bg-brand-card/45 p-2.5 rounded-xl border border-brand-border/30">
              <span className="text-brand-textMuted font-bold uppercase tracking-wider text-[9px]">Game Mode</span>
              <span className="text-brand-light font-black uppercase">
                {customSettings.gameMode === "survival" ? "Survival (HP)" : "Classic (Score)"}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 bg-brand-card/45 p-2.5 rounded-xl border border-brand-border/30">
              <span className="text-brand-textMuted font-bold uppercase tracking-wider text-[9px]">Target / HP</span>
              <span className="text-brand-light font-black">
                {customSettings.gameMode === "survival" ? `${customSettings.startingHP} HP` : `${customSettings.targetScore} Goals`}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 bg-brand-card/45 p-2.5 rounded-xl border border-brand-border/30">
              <span className="text-brand-textMuted font-bold uppercase tracking-wider text-[9px]">Player Pool</span>
              <span className="text-brand-light font-black uppercase">
                {customSettings.difficulty === "famous" ? "Famous Only" : customSettings.difficulty === "elite" ? "Elite Only" : "All Players"}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 bg-brand-card/45 p-2.5 rounded-xl border border-brand-border/30">
              <span className="text-brand-textMuted font-bold uppercase tracking-wider text-[9px]">Timer</span>
              <span className="text-brand-light font-black">
                {customSettings.timeLimit}s / Round
              </span>
            </div>
          </div>
          
          <div className="flex flex-col gap-1 bg-brand-card/45 p-3 rounded-xl border border-brand-border/30 text-xs">
            <span className="text-brand-textMuted font-bold uppercase tracking-wider text-[9px]">League Restriction</span>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {(() => {
                const filters = customSettings.regionFilter;
                if (!filters || filters === 'all' || (Array.isArray(filters) && (filters.includes('all') || filters.length === 0))) {
                  return <span className="bg-brand-primary/15 text-brand-primary px-2.5 py-1 rounded-lg font-black uppercase text-[10px] border border-brand-primary/20">All Leagues Allowed</span>;
                }
                const filterArray = Array.isArray(filters) ? filters : [filters];
                return filterArray.map(f => {
                  let label = f;
                  if (f === 'europe') label = 'Europe Top Leagues';
                  else if (f === 'asia') label = 'Saudi Pro League';
                  else if (f === 'americas') label = 'Major League Soccer (MLS)';
                  return (
                    <span key={f} className="bg-brand-accent/15 text-brand-accent px-2.5 py-1 rounded-lg font-black uppercase text-[10px] border border-brand-accent/20">
                      {label}
                    </span>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-6">
        {/* Name Customization Section (Simplified - Nickname change is done in Main Menu) */}
        <div className="flex flex-col gap-2">
          <label className="text-xs uppercase tracking-wider font-extrabold text-brand-secondary/80">Your Identity</label>
          <div className="bg-brand-dark/60 border border-brand-border/60 rounded-xl px-4 py-3 text-sm font-extrabold text-brand-light">
            {selfName}
          </div>
        </div>

        {/* Locked State or Team Entry Section */}
        {isSelfLocked ? (
          <div className="bg-emerald-500/10 border border-emerald-500/30 p-6 rounded-2xl flex flex-col items-center gap-3 text-center animate-scale-in">
            <CheckCircle2 className="w-10 h-10 text-brand-accent animate-bounce" />
            <div>
              <p className="font-bold text-brand-light text-base">Your team is locked in!</p>
              <p className="text-brand-textMuted text-xs mt-1">Waiting for the other player to submit their team...</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 relative" ref={autocompleteRef}>
            <label className="text-xs uppercase tracking-wider font-extrabold text-brand-secondary/80">Submit a Football Team</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={teamInput}
                  onChange={handleTeamChange}
                  onKeyDown={handleKeyDown}
                  placeholder="e.g. Manchester United, Real Madrid, Inter Milan..."
                  className="w-full bg-brand-dark/75 border border-brand-border text-brand-light rounded-xl pl-4 pr-10 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all placeholder:text-brand-textMuted/50"
                />
                {teamInput && (
                  <Shield className="w-4 h-4 text-brand-primary/60 absolute right-3.5 top-3.5" />
                )}
                
                {/* Auto-Complete Suggestions dropdown - Nested inside relative wrapper for full-width responsiveness */}
                {showSuggestions && suggestions.length > 0 && (
                  <ul className="absolute z-50 left-0 right-0 top-[48px] bg-brand-card border border-brand-border/80 rounded-xl shadow-2xl max-h-48 overflow-y-auto divide-y divide-brand-border/30 animate-scale-in">
                    {suggestions.map((team, idx) => (
                      <li
                        key={team}
                        onClick={() => selectSuggestion(team)}
                        className={`px-4 py-2.5 text-sm cursor-pointer transition-colors flex items-center justify-between ${
                          idx === activeSuggestionIndex ? 'bg-brand-primary text-brand-dark font-black shadow-sm' : 'text-brand-light hover:bg-brand-primary/10'
                        }`}
                      >
                        <span>{team}</span>
                        <span className="text-[9px] font-black bg-brand-secondary text-brand-dark px-2 py-0.5 rounded uppercase">Select</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                onClick={handleTeamSubmit}
                disabled={!teamInput.trim()}
                className="btn-neon-primary disabled:opacity-50 disabled:cursor-not-allowed rounded-xl px-5 py-3 text-sm font-black uppercase flex items-center gap-2 active:translate-y-[1px] cursor-pointer"
              >
                <Send className="w-4 h-4" /> Lock In
              </button>
            </div>
          </div>
        )}

        {/* Locked In Players Status Box */}
        <div className="bg-brand-card/40 border border-brand-border/30 p-5 rounded-2xl flex flex-col gap-3">
          <div className="flex justify-between items-center text-xs text-brand-textMuted uppercase font-semibold">
            <span>Ready State</span>
            <span>{pendingTeams.length}/2 Locked In</span>
          </div>

          {/* Progress bar */}
          <div className="w-full bg-brand-dark rounded-full h-2 overflow-hidden border border-brand-border/20">
            <div
              className="bg-brand-primary h-full transition-all duration-500 ease-out shadow-[0_0_8px_#00ff87]"
              style={{ width: `${(pendingTeams.length / 2) * 100}%` }}
            />
          </div>

          <div className="flex flex-col gap-2 mt-1">
            {pendingTeams.length === 0 ? (
              <p className="text-xs text-brand-textMuted text-center py-2 italic">No teams locked in yet. Be the first!</p>
            ) : (
              pendingTeams.map((name, i) => (
                <div key={i} className="flex items-center gap-2 text-xs bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 rounded-lg text-emerald-400 font-extrabold">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                  <span>{name} has locked in a team!</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
