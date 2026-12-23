import React, { useState } from "react";
import { X, ChevronRight, ChevronLeft, Play, Zap, Trophy, Calendar } from "lucide-react";
import { getActiveSportConfig, sportKey } from "../config/sport";

function buildSlides(sportCfg) {
  return [
    {
      icon: <div className="text-6xl">{sportCfg.emoji}</div>,
      title: "How to Play",
      description: (
        <div className="flex flex-col gap-3 text-left">
          <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="w-6 h-6 flex-shrink-0 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center text-xs font-black">1</span>
            <p className="text-sm text-brand-textMuted leading-relaxed">
              {sportCfg.onboarding.step1Before}
              <span className="text-white font-bold">{sportCfg.onboarding.step1Bold}</span>
              {sportCfg.onboarding.step1After}
            </p>
          </div>
          <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="w-6 h-6 flex-shrink-0 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center text-xs font-black">2</span>
            <p className="text-sm text-brand-textMuted leading-relaxed">
              {sportCfg.onboarding.step2Before}
              <span className="text-white font-bold">{sportCfg.onboarding.step2Bold}</span>
              {sportCfg.onboarding.step2After}
            </p>
          </div>
          <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="w-6 h-6 flex-shrink-0 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center text-xs font-black">3</span>
            <p className="text-sm text-brand-textMuted leading-relaxed">
              You have a <span className="text-white font-bold">time limit</span> — the faster you answer, the more XP you earn!
            </p>
          </div>
        </div>
      ),
      accent: "from-emerald-500/20 to-teal-600/10",
      border: "border-emerald-500/30",
    },
    {
      icon: <Zap className="w-14 h-14 text-amber-400" />,
      title: "Earn XP & Level Up",
      description: (
        <div className="flex flex-col gap-3 text-left">
          <div className="flex items-center justify-between bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-sm text-brand-textMuted">Correct answer</span>
            <span className="text-emerald-400 font-black text-sm">+10 XP</span>
          </div>
          <div className="flex items-center justify-between bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-sm text-brand-textMuted">Fast answer (≤⅓ timer)</span>
            <span className="text-amber-400 font-black text-sm">+5 XP bonus</span>
          </div>
          <div className="flex items-center justify-between bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-sm text-brand-textMuted">Streak ≥ 5</span>
            <span className="text-amber-400 font-black text-sm">+5 XP bonus</span>
          </div>
          <div className="flex items-center justify-between bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-sm text-brand-textMuted">Hard Mode</span>
            <span className="text-rose-400 font-black text-sm">2× XP</span>
          </div>
          <p className="text-xs text-brand-textMuted text-center mt-1">Every 100 XP = 1 Level 🎯</p>
        </div>
      ),
      accent: "from-amber-500/20 to-orange-600/10",
      border: "border-amber-500/30",
    },
    {
      icon: <Calendar className="w-14 h-14 text-blue-400" />,
      title: "Game Modes",
      description: (
        <div className="flex flex-col gap-3 text-left">
          <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-xl">🎮</span>
            <div>
              <p className="text-sm font-bold text-white">Single Player</p>
              <p className="text-xs text-brand-textMuted">Endless mode, 3 lives. Beat your high score!</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-xl">📅</span>
            <div>
              <p className="text-sm font-bold text-white">Daily Challenge</p>
              <p className="text-xs text-brand-textMuted">One puzzle per day. Share your result & build streaks!</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
            <span className="text-xl">⚔️</span>
            <div>
              <p className="text-sm font-bold text-white">Multiplayer</p>
              <p className="text-xs text-brand-textMuted">Quick match or ranked — compete live vs real players!</p>
            </div>
          </div>
        </div>
      ),
      accent: "from-blue-500/20 to-indigo-600/10",
      border: "border-blue-500/30",
    },
  ];
}

const BASE_STORAGE_KEY = "crossteam_clash_onboarding_seen";

export function shouldShowOnboarding() {
  return !localStorage.getItem(sportKey(BASE_STORAGE_KEY));
}

export function markOnboardingSeen() {
  localStorage.setItem(sportKey(BASE_STORAGE_KEY), "1");
}

export default function OnboardingModal({ onClose }) {
  const [slide, setSlide] = useState(0);
  const slides = buildSlides(getActiveSportConfig());
  const isLast = slide === slides.length - 1;
  const current = slides[slide];

  const handleNext = () => {
    if (isLast) {
      handleClose();
    } else {
      setSlide((s) => s + 1);
    }
  };

  const handleClose = () => {
    markOnboardingSeen();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div
        className={`relative w-full max-w-md bg-gradient-to-b ${current.accent} glass-panel rounded-3xl border ${current.border} shadow-2xl overflow-hidden animate-scale-in`}
        style={{ minHeight: 480 }}
      >
        {/* Close button */}
        <button
          onClick={handleClose}
          className="absolute top-4 right-4 p-2 rounded-full bg-white/5 hover:bg-white/10 text-brand-textMuted hover:text-white transition-all cursor-pointer z-10"
          id="onboarding-close-btn"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Slide indicators */}
        <div className="absolute top-5 left-1/2 -translate-x-1/2 flex gap-1.5">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={() => setSlide(i)}
              className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                i === slide ? "w-6 bg-emerald-400" : "w-2 bg-white/20 hover:bg-white/30"
              }`}
            />
          ))}
        </div>

        {/* Content */}
        <div className="flex flex-col items-center gap-6 px-8 pt-14 pb-8 h-full">
          {/* Icon */}
          <div className="flex items-center justify-center w-24 h-24 rounded-2xl bg-white/5 border border-white/10">
            {current.icon}
          </div>

          {/* Title */}
          <h2 className="text-2xl font-black text-brand-light uppercase tracking-wide text-center">
            {current.title}
          </h2>

          {/* Description */}
          <div className="w-full flex-1">
            {current.description}
          </div>

          {/* Navigation */}
          <div className="w-full flex items-center justify-between gap-4 mt-2">
            {slide > 0 ? (
              <button
                onClick={() => setSlide((s) => s - 1)}
                className="flex items-center gap-1.5 text-xs font-black uppercase text-brand-textMuted hover:text-white transition-colors cursor-pointer px-4 py-2 rounded-xl border border-white/10 hover:border-white/20"
              >
                <ChevronLeft className="w-4 h-4" />
                Back
              </button>
            ) : (
              <div />
            )}

            <button
              onClick={handleNext}
              id="onboarding-next-btn"
              className={`flex items-center gap-2 px-6 py-3 rounded-xl font-black text-sm uppercase tracking-wider transition-all cursor-pointer hover:scale-[1.03] active:scale-[0.97] ${
                isLast
                  ? "bg-emerald-500 hover:bg-emerald-400 text-white shadow-[0_0_20px_rgba(16,185,129,0.4)]"
                  : "bg-white/10 hover:bg-white/15 text-white border border-white/20"
              }`}
            >
              {isLast ? (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Let's Play!
                </>
              ) : (
                <>
                  Next
                  <ChevronRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

          {/* Skip */}
          {!isLast && (
            <button
              onClick={handleClose}
              className="text-[10px] text-brand-textMuted hover:text-brand-light font-bold uppercase tracking-widest cursor-pointer transition-colors"
            >
              Skip Tutorial
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
