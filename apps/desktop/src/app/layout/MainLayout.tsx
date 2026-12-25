import { Suspense, useEffect, useRef } from 'react';
import { Outlet } from 'react-router-dom';
import { ShieldCheck, Sparkles, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { OnboardingModal } from '../../components/OnboardingModal';
import { UpdateToast } from '../../components/UpdateToast';
import { recordWorkScrollTop, useRecoveryStore } from '../../lib/persistenceBridge';
import { useAppStore } from '../../stores/useAppStore';

function PageFallback() {
  return (
    <div className="flex h-full items-center justify-center p-8 text-sm text-muted-foreground">
      Yuklanmoqda...
    </div>
  );
}

export function MainLayout() {
  const bannerMessage = useRecoveryStore((s) => s.bannerMessage);
  const bannerKind = useRecoveryStore((s) => s.bannerKind);
  const setBanner = useRecoveryStore((s) => s.setBanner);
  const routeRefreshKey = useAppStore((s) => s.routeRefreshKey);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const onScroll = () => recordWorkScrollTop(el.scrollTop);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="flex h-screen w-full app-glass-canvas overflow-hidden relative">
      <OnboardingModal />
      <UpdateToast />
      <Sidebar />
      <div className="flex flex-col flex-1 h-full min-w-0">
        <TopBar />
        <main
          ref={mainRef}
          data-scroll-container="main"
          className="flex-1 overflow-y-auto p-5 sm:p-6 bg-transparent"
          style={{ contain: 'layout style' }}
        >
          {bannerMessage && (
            <div
              className={`mb-4 glass-panel rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium ${
                bannerKind === 'update'
                  ? 'border-blue-400/55 text-blue-950 dark:text-blue-100'
                  : 'border-emerald-400/50 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {bannerKind === 'update' ? (
                  <Sparkles className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                ) : (
                  <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{bannerMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Yopish"
                className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <Suspense fallback={<PageFallback />}>
            <div key={routeRefreshKey} className="h-full">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
