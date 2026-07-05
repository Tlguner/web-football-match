/**
 * CrossTeam Clash Sound Effects
 * All sounds are generated with the Web Audio API — zero external files, zero network requests.
 * Respects user's mute preference stored in localStorage.
 */

const STORAGE_KEY = "crossteam_clash_sound_enabled";

export function isSoundEnabled() {
  const val = localStorage.getItem(STORAGE_KEY);
  return val === null ? true : val === "true"; // default ON
}

export function setSoundEnabled(enabled) {
  localStorage.setItem(STORAGE_KEY, String(enabled));
}

export function toggleSound() {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  return next;
}

/** Get or lazily create the shared AudioContext */
let _ctx = null;
function getCtx() {
  if (!_ctx) {
    try {
      _ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      return null;
    }
  }
  // Resume if browser suspended it (autoplay policy)
  if (_ctx.state === "suspended") {
    _ctx.resume().catch(() => {});
  }
  return _ctx;
}

/** Low-level tone helper */
function playTone(frequency, type, startTime, duration, gainValue, ctx, masterGain) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startTime);
  gain.gain.setValueAtTime(gainValue, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(startTime);
  osc.stop(startTime + duration);
}

/**
 * ✅ Correct answer — short triumphant 3-note fanfare
 */
export function playCorrect() {
  if (!isSoundEnabled()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.42, ctx.currentTime); // Increased from 0.25
  master.connect(ctx.destination);

  const now = ctx.currentTime;
  playTone(523.25, "sine", now,       0.12, 0.6, ctx, master); // C5
  playTone(659.25, "sine", now + 0.1, 0.12, 0.6, ctx, master); // E5
  playTone(783.99, "sine", now + 0.2, 0.22, 0.7, ctx, master); // G5
}

/**
 * ❌ Wrong answer — short buzzer tone
 */
export function playWrong() {
  if (!isSoundEnabled()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.35, ctx.currentTime); // Increased from 0.2
  master.connect(ctx.destination);

  const now = ctx.currentTime;
  playTone(220, "sawtooth", now,       0.1,  0.5, ctx, master);
  playTone(196, "sawtooth", now + 0.1, 0.15, 0.5, ctx, master);
}

/**
 * ⏱️ Timeout — descending tones
 */
export function playTimeout() {
  if (!isSoundEnabled()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.32, ctx.currentTime); // Increased from 0.18
  master.connect(ctx.destination);

  const now = ctx.currentTime;
  playTone(330, "sine", now,       0.12, 0.5, ctx, master);
  playTone(277, "sine", now + 0.15, 0.12, 0.5, ctx, master);
  playTone(220, "sine", now + 0.3,  0.2,  0.5, ctx, master);
}

/**
 * 🔥 Streak milestone (≥5) — ascending spiral
 */
export function playStreak() {
  if (!isSoundEnabled()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.38, ctx.currentTime); // Increased from 0.22
  master.connect(ctx.destination);

  const notes = [392, 440, 494, 523, 587, 659];
  const now = ctx.currentTime;
  notes.forEach((freq, i) => {
    playTone(freq, "sine", now + i * 0.07, 0.12, 0.5 + i * 0.05, ctx, master);
  });
}

/**
 * 🎉 Level up — special reward fanfare
 */
export function playLevelUp() {
  if (!isSoundEnabled()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.48, ctx.currentTime); // Increased from 0.28
  master.connect(ctx.destination);

  const now = ctx.currentTime;
  const pattern = [
    [523, 0.0],  // C5
    [659, 0.1],  // E5
    [784, 0.2],  // G5
    [1047, 0.35], // C6
    [784, 0.5],  // G5
    [1047, 0.65], // C6
  ];
  pattern.forEach(([freq, offset]) => {
    playTone(freq, "sine", now + offset, 0.18, 0.55, ctx, master);
  });
}
