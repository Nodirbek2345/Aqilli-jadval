import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { ShieldCheck, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { OnboardingModal } from '../../components/OnboardingModal';
import { useRecoveryStore } from '../../lib/persistenceBridge';

function PageFallback() {
  return (
    <div className="flex h-full items-center justify-center p-8 text-sm text-muted-foreground">
      Yuklanmoqda...
    </div>
  );
}

export function MainLayout() {
  const bannerMessage = useRecoveryStore((s) => s.bannerMessage);
  const setBanner = useRecoveryStore((s) => s.setBanner);

  return (
    <div className="flex h-screen w-full app-glass-canvas overflow-hidden relative">
      <OnboardingModal />
      <Sidebar />
      <div className="flex flex-col flex-1 h-full min-w-0">
        <TopBar />
        <main
          className="flex-1 overflow-y-auto p-5 sm:p-6 bg-transparent"
          style={{ contain: 'layout style' }}
        >
          {bannerMessage && (
            <div className="mb-4 glass-panel rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 border-emerald-400/50 text-xs font-medium text-emerald-900 dark:text-emerald-200">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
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
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
