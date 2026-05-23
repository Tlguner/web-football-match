import React, { useState, useEffect, useRef } from 'react';
import { Shield, Sparkles, Send, CheckCircle2, Loader2, Edit3 } from 'lucide-react';
import { fuzzySearch } from '../utils/fuzzy';

export default function Lobby({
  allTeams,
  pendingTeams,
  selfName,
  selfSocketId,
  onSubmitTeam,
  onSetName,
  isSelfLocked
}) {
  const [nameInput, setNameInput] = useState(selfName);
  const [isEditingName, setIsEditingName] = useState(false);
  const [teamInput, setTeamInput] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);

  const autocompleteRef = useRef(null);

  // Sync initial name
  useEffect(() => {
    setNameInput(selfName);
  }, [selfName]);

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
      const filtered = fuzzySearch(val, allTeams, 6);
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
    const validTeam = allTeams.find(t => t.toLowerCase() === val.toLowerCase());
    if (validTeam) {
      onSubmitTeam(validTeam);
      setTeamInput('');
    } else {
      alert("Please select a valid football team from the autocomplete dropdown suggestions list.");
    }
  };

  return (
    <div className="glass-panel p-8 rounded-3xl max-w-2xl w-full flex flex-col gap-8 animate-fade-in shadow-2xl">
      <div className="flex flex-col gap-2 text-center sm:text-left border-b border-brand-border/40 pb-5">
        <div className="flex items-center gap-3 justify-center sm:justify-start">
          <div className="p-3 bg-brand-primary/10 rounded-2xl text-brand-primary animate-pulse-slow">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Round Setup</h2>
            <p className="text-brand-textMuted text-sm">Lock in your team and prepare for the race!</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        {/* Name Customization Section */}
        <div className="flex flex-col gap-2">
          <label className="text-xs uppercase tracking-wider font-semibold text-brand-textMuted">Your Identity</label>
          {isEditingName ? (
            <form onSubmit={handleNameSubmit} className="flex gap-2 animate-scale-in">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={20}
                placeholder="Enter nickname..."
                className="bg-brand-dark border border-brand-primary/50 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/40 flex-1"
                autoFocus
              />
              <button type="submit" className="bg-brand-primary hover:bg-brand-primary/95 text-white rounded-xl px-4 py-2.5 text-sm font-semibold transition-all shadow-[0_0_15px_rgba(99,102,241,0.3)]">
                Save
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between bg-brand-dark/40 border border-brand-border/30 rounded-xl px-4 py-3">
              <span className="font-bold text-brand-primary">{selfName}</span>
              <button
                onClick={() => setIsEditingName(true)}
                className="flex items-center gap-1.5 text-xs text-brand-textMuted hover:text-white transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit Name
              </button>
            </div>
          )}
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
            <label className="text-xs uppercase tracking-wider font-semibold text-brand-textMuted">Submit a Football Team</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={teamInput}
                  onChange={handleTeamChange}
                  onKeyDown={handleKeyDown}
                  placeholder="e.g. Manchester United, Real Madrid, Inter Milan..."
                  className="w-full bg-brand-dark border border-brand-border text-white rounded-xl pl-4 pr-10 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:border-brand-primary transition-all placeholder:text-brand-border/60"
                />
                {teamInput && (
                  <Shield className="w-4 h-4 text-brand-border/80 absolute right-3.5 top-3.5" />
                )}
                
                {/* Auto-Complete Suggestions dropdown - Nested inside relative wrapper for full-width responsiveness */}
                {showSuggestions && suggestions.length > 0 && (
                  <ul className="absolute z-50 left-0 right-0 top-[48px] bg-brand-card border border-brand-border/80 rounded-xl shadow-2xl max-h-48 overflow-y-auto divide-y divide-brand-border/30 animate-scale-in">
                    {suggestions.map((team, idx) => (
                      <li
                        key={team}
                        onClick={() => selectSuggestion(team)}
                        className={`px-4 py-2.5 text-sm cursor-pointer transition-colors flex items-center justify-between ${
                          idx === activeSuggestionIndex ? 'bg-brand-primary/20 text-white font-semibold' : 'text-brand-light hover:bg-brand-dark/60'
                        }`}
                      >
                        <span>{team}</span>
                        <span className="text-[10px] opacity-40 bg-brand-dark px-1.5 py-0.5 rounded uppercase">Select</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                onClick={handleTeamSubmit}
                disabled={!teamInput.trim()}
                className="bg-brand-primary hover:bg-brand-primary/95 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl px-5 py-3 text-sm font-semibold transition-all flex items-center gap-2 shadow-[0_4px_20px_rgba(99,102,241,0.25)] active:translate-y-[1px]"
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
              className="bg-brand-primary h-full transition-all duration-500 ease-out shadow-[0_0_8px_#6366f1]"
              style={{ width: `${(pendingTeams.length / 2) * 100}%` }}
            />
          </div>

          <div className="flex flex-col gap-2 mt-1">
            {pendingTeams.length === 0 ? (
              <p className="text-xs text-brand-textMuted text-center py-2 italic">No teams locked in yet. Be the first!</p>
            ) : (
              pendingTeams.map((name, i) => (
                <div key={i} className="flex items-center gap-2 text-xs bg-brand-dark/50 border border-brand-border/20 px-3 py-2 rounded-lg text-emerald-400 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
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
