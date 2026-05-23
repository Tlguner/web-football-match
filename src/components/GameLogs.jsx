import React, { useEffect, useRef } from 'react';
import { Terminal, MessageSquare } from 'lucide-react';

export default function GameLogs({ logs }) {
  const scrollRef = useRef(null);

  // Auto scroll to bottom when new logs arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="glass-panel p-6 rounded-2xl w-full flex-1 flex flex-col gap-4 animate-scale-in">
      <div className="flex items-center gap-2 border-b border-brand-border pb-3">
        <Terminal className="text-brand-primary w-5 h-5" />
        <h2 className="font-semibold text-lg">Match Feed</h2>
      </div>

      <div
        ref={scrollRef}
        className="flex flex-col gap-2.5 overflow-y-auto max-h-[180px] lg:max-h-[220px] flex-1 pr-1 pb-4 font-mono text-xs"
      >
        {logs.length === 0 ? (
          <p className="text-brand-textMuted text-center py-8 italic">No match activity logged yet.</p>
        ) : (
          logs.map((log, index) => {
            const isSystem = log.isSystem;
            let logStyle = 'text-brand-light';
            if (isSystem) {
              if (log.message.includes('🏆') || log.message.includes('WON')) {
                logStyle = 'text-emerald-400 font-bold bg-emerald-400/5 p-1 rounded border border-emerald-500/10';
              } else if (log.message.includes('❌') || log.message.includes('Time\'s up')) {
                logStyle = 'text-rose-400 font-bold bg-rose-400/5 p-1 rounded border border-rose-500/10';
              } else {
                logStyle = 'text-brand-primary font-medium';
              }
            }

            return (
              <div key={index} className={`flex items-start gap-2 leading-relaxed transition-all ${logStyle}`}>
                <span className="opacity-35 select-none font-sans">[{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}]</span>
                <span className="flex-1 whitespace-pre-wrap">{log.message}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
