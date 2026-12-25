import { useEffect, useRef, useState } from 'react';
// @ts-ignore
import SplashRobot from '../assets/splash-robot.jpg';

const SPLASH_VISIBLE_MS = 2000;
const SPLASH_FADE_MS = 420;

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const [phase, setPhase] = useState<'enter' | 'ready' | 'exit'>('enter');
  const [progress, setProgress] = useState(14);
  const exitedRef = useRef(false);
  const skipDoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const startExit = () => {
      if (exitedRef.current) return;
      exitedRef.current = true;
      setPhase('exit');
      skipDoneTimerRef.current = setTimeout(onDone, SPLASH_FADE_MS);
    };

    // Smooth GPU-composited progress sweep while app state & routes hydrate underneath
    const raf = requestAnimationFrame(() => {
      setProgress(100);
    });
    const readyTimer = setTimeout(() => {
      setPhase('ready');
    }, SPLASH_VISIBLE_MS - 450);
    const exitTimer = setTimeout(startExit, SPLASH_VISIBLE_MS);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        startExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(readyTimer);
      clearTimeout(exitTimer);
      if (skipDoneTimerRef.current) clearTimeout(skipDoneTimerRef.current);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onDone]);

  const handleSkip = () => {
    if (exitedRef.current) return;
    exitedRef.current = true;
    setPhase('exit');
    skipDoneTimerRef.current = setTimeout(onDone, SPLASH_FADE_MS);
  };

  return (
    <div
      onClick={handleSkip}
      role="status"
      aria-label="Aqlli jadval yuklanmoqda"
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center select-none cursor-pointer transition-opacity duration-[420ms] ease-out ${
        phase === 'exit' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #0c192c 0%, #060d18 52%, #03060c 100%)',
      }}
    >
      {/* Ambient glow behind the robot */}
      <div
        className="absolute w-[380px] h-[380px] sm:w-[460px] sm:h-[460px] rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.22) 0%, rgba(37, 99, 235, 0.08) 48%, transparent 72%)',
        }}
      />

      {/* Robot artwork */}
      <div className="relative flex flex-col items-center px-6">
        <div
          className="relative w-[240px] h-[240px] sm:w-[300px] sm:h-[300px] rounded-3xl overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.65)] border border-sky-400/20"
          style={{ animation: 'splash-float 2.8s ease-in-out infinite' }}
        >
          <img
            src={SplashRobot}
            alt="Aqlli Jadval AI"
            className="w-full h-full object-cover"
            decoding="sync"
            draggable={false}
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 45%, transparent 56%, rgba(5, 10, 18, 0.45) 100%)',
            }}
          />
        </div>

        {/* Title */}
        <h1 className="mt-6 text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Aqlli Jadval
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm font-medium text-sky-200/80 tracking-wide">
          AI Dars Jadvali Boshqaruv Tizimi
        </p>

        {/* Smooth progress bar */}
        <div className="mt-6 w-56 sm:w-64 h-1.5 rounded-full bg-white/10 overflow-hidden border border-white/10">
          <div
            className="h-full rounded-full"
            style={{
              width: `${progress}%`,
              background: 'linear-gradient(90deg, #38bdf8 0%, #60a5fa 50%, #a5b4fc 100%)',
              transition: `width ${SPLASH_VISIBLE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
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
