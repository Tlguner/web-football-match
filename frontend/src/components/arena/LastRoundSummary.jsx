// Shown on the match end screen, which covers the normal round reveal
export default function LastRoundSummary({ roundResult, team1, team2 }) {
  if (!roundResult) return null;

  // playerDetails is only present when somebody really guessed (not on AFK wins)
  const guessed = roundResult.reason === "win" && Boolean(roundResult.playerDetails);
  const others = (roundResult.allAnswers || []).filter(
    (p) => !guessed || p.name !== roundResult.answer,
  );
  if (!guessed && others.length === 0) return null;

  const shown = others.slice(0, 5).map((p) => p.name).join(", ");
  const hiddenCount = others.length - 5;

  return (
    <div className="w-full bg-brand-dark/65 border border-brand-border/60 p-3.5 rounded-2xl text-xs flex flex-col gap-1.5 shadow-inner">
      <p className="text-brand-secondary uppercase font-black tracking-wider text-[10px]">
        Last Round
      </p>
      {team1 && team2 && (
        <p className="text-brand-textMuted font-semibold">
          {team1} & {team2}
        </p>
      )}
      <div className="h-px bg-brand-border/30 my-0.5" />
      {guessed ? (
        <>
          <p className="text-brand-textMuted">{roundResult.winner} answered:</p>
          <p className="text-lg font-black text-white break-words">
            {roundResult.answer}
          </p>
        </>
      ) : (
        <p className="text-brand-textMuted">Nobody found the answer in time.</p>
      )}
      {others.length > 0 && (
        <p className="text-brand-textMuted leading-relaxed break-words">
          {guessed ? "Other correct answers: " : "Correct answers: "}
          <span className="text-brand-light font-semibold">{shown}</span>
          {hiddenCount > 0 && ` +${hiddenCount} more`}
        </p>
      )}
    </div>
  );
}
