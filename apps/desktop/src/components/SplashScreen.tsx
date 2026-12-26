import { useCallback, useEffect, useRef, useState } from 'react';
// @ts-ignore
import SplashRobot from '../assets/splash-robot.jpg';

const SPLASH_VISIBLE_MS = 1650;
const SPLASH_FADE_MS = 320;

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const [phase, setPhase] = useState<'enter' | 'ready' | 'exit'>('enter');
  const [imgReady, setImgReady] = useState(false);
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
    }, SPLASH_VISIBLE_MS - 350);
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
          'radial-gradient(circle at 50% 42%, #0c192c 0%, #060d18 52%, #03060c 100%)',
        transition: `opacity ${SPLASH_FADE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
      }}
    >
      {/* Static ambient glow (non-animated so GPU caches it once) */}
      <div
        aria-hidden="true"
        className="absolute w-[380px] h-[380px] sm:w-[460px] sm:h-[460px] rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.22) 0%, rgba(37, 99, 235, 0.08) 48%, transparent 72%)',
        }}
      />

      {/* Content */}
      <div className="relative flex flex-col items-center px-6">
        {/* Static outer shadow wrapper so the floating inner layer never re-blurs an 80px shadow every frame */}
        <div className="relative w-[240px] h-[240px] sm:w-[300px] sm:h-[300px] rounded-3xl shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
          <div className="w-full h-full rounded-3xl overflow-hidden border border-sky-400/20 bg-[#0b1627] splash-float-layer">
            <img
              src={SplashRobot}
              alt="Aqlli Jadval AI"
              decoding="async"
              fetchPriority="high"
              draggable={false}
              onLoad={() => setImgReady(true)}
              className={`w-full h-full object-cover transition-opacity duration-200 ${
                imgReady ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 50% 45%, transparent 56%, rgba(5, 10, 18, 0.45) 100%)',
              }}
            />
          </div>
        </div>

        {/* Title */}
        <h1 className="mt-6 text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Aqlli Jadval
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm font-medium text-sky-200/80 tracking-wide">
          AI Dars Jadvali Boshqaruv Tizimi
        </p>

        {/* Pure CSS GPU-composited progress sweep (scaleX, zero layout/reflow!) */}
        <div className="mt-6 w-56 sm:w-64 h-1.5 rounded-full bg-white/10 overflow-hidden border border-white/10">
          <div
            className="h-full w-full rounded-full splash-progress-bar"
            style={{
              background: 'linear-gradient(90deg, #38bdf8 0%, #60a5fa 50%, #a5b4fc 100%)',
              animationDuration: `${SPLASH_VISIBLE_MS}ms`,
            }}
          />
        </div>
        <span className="mt-2.5 text-[11px] font-medium text-slate-300/75">
          {phase === 'ready' ? 'Tayyor!' : 'Yuklanmoqda...'}
        </span>
        <p className="mt-6 text-[11px] font-medium text-sky-200/70 tracking-wide">
          Dasturchi: Bekmurodov Nodirbek
        </p>
      </div>
    </div>
  );
}
