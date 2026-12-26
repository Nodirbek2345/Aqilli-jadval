import { useCallback, useEffect, useRef, useState } from 'react';

const SPLASH_VISIBLE_MS = 1800;
const SPLASH_FADE_MS = 340;

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const [phase, setPhase] = useState<'enter' | 'ready' | 'exit'>('enter');
  const exitedRef = useRef(false);
  const exitDoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const startExit = useCallback(() => {
    if (exitedRef.current) return;
    exitedRef.current = true;
    setPhase('exit');
    exitDoneTimerRef.current = setTimeout(() => {
      onDoneRef.current();
    }, SPLASH_FADE_MS);
  }, []);

  useEffect(() => {
    const readyTimer = setTimeout(() => {
      setPhase((cur) => (cur === 'exit' ? cur : 'ready'));
    }, SPLASH_VISIBLE_MS - 360);
    const exitTimer = setTimeout(startExit, SPLASH_VISIBLE_MS);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        startExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(readyTimer);
      clearTimeout(exitTimer);
      if (exitDoneTimerRef.current) clearTimeout(exitDoneTimerRef.current);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [startExit]);

  return (
    <div
      onClick={startExit}
      role="status"
      aria-label="Aqlli jadval yuklanmoqda"
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center select-none cursor-pointer splash-overlay ${
        phase === 'exit' ? 'splash-overlay-exit' : ''
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 48%, #0e2038 0%, #071120 48%, #03070f 100%)',
        transition: `opacity ${SPLASH_FADE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
      }}
    >
      {/* Calm GPU-composited breathing ambient glow behind title */}
      <div
        aria-hidden="true"
        className="absolute w-[340px] h-[220px] sm:w-[520px] sm:h-[280px] rounded-full pointer-events-none splash-aura"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(56, 189, 248, 0.24) 0%, rgba(99, 102, 241, 0.1) 48%, transparent 74%)',
        }}
      />

      {/* Minimalist ultra-clean centered block (matching Image 2 only) */}
      <div className="relative flex flex-col items-center px-6 text-center">
        {/* Subtle animated hairline accent above wordmark */}
        <div
          aria-hidden="true"
          className="mb-4 w-12 h-[2px] rounded-full splash-accent-line"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, #38bdf8 50%, #a5b4fc 100%)',
          }}
        />

        {/* Main wordmark */}
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-white via-sky-50 to-sky-200/85 splash-title-enter drop-shadow-[0_6px_24px_rgba(56,189,248,0.18)]">
          Aqlli Jadval
        </h1>

        {/* Subtitle */}
        <p className="mt-2.5 text-xs sm:text-[13px] font-semibold uppercase tracking-[0.18em] text-sky-200/80 splash-subtitle-enter">
          AI Dars Jadvali Boshqaruv Tizimi
        </p>

        {/* Sleek animated progress bar with luminous sliding shimmer */}
        <div className="relative mt-8 w-64 sm:w-80 h-1.5 rounded-full bg-white/[0.08] overflow-hidden border border-white/[0.12] shadow-[0_0_24px_rgba(56,189,248,0.16)] splash-bar-enter">
          <div
            className="h-full w-full rounded-full splash-progress-bar"
            style={{
              background:
                'linear-gradient(90deg, #0ea5e9 0%, #38bdf8 38%, #818cf8 78%, #c7d2fe 100%)',
              animationDuration: `${SPLASH_VISIBLE_MS}ms`,
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-24 pointer-events-none splash-bar-shimmer"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.65) 50%, transparent 100%)',
            }}
          />
        </div>

        {/* Status text with subtle animated dots */}
        <div
          className={`mt-3.5 text-xs font-medium tracking-wide flex items-center justify-center gap-0.5 transition-colors duration-200 splash-status-enter ${
            phase === 'ready' ? 'text-sky-200' : 'text-slate-300/75'
          }`}
        >
          {phase === 'ready' ? (
            <span>Tayyor!</span>
          ) : (
            <>
              <span>Yuklanmoqda</span>
              <span className="inline-flex w-4 justify-start">
                <span className="splash-dot splash-dot-1">.</span>
                <span className="splash-dot splash-dot-2">.</span>
                <span className="splash-dot splash-dot-3">.</span>
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
