import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { AppRouter, preloadAllRoutesIdle } from './app/router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SplashScreen } from './components/SplashScreen';
import { applyThemeClass, useThemeStore } from './stores/useThemeStore';
import { useUpdateStore } from './stores/useUpdateStore';
import { useDataStore } from './stores/useDataStore';
import {
  hasPendingUpdateResume,
  initPersistenceBridge,
  scheduleSessionRouteSave,
  useRecoveryStore,
} from './lib/persistenceBridge';

const UPDATE_CHECK_INTERVAL_MS = 2 * 60 * 1000; // 2 daqiqa (dasturdan chiqmasdan jonli tekshiruv)

function RouteSessionTracker() {
  const location = useLocation();
  const navigate = useNavigate();
  const resumeRoute = useRecoveryStore((s) => s.resumeRoute);
  const resumeScrollTop = useRecoveryStore((s) => s.resumeScrollTop);
  const consumeResumeRoute = useRecoveryStore((s) => s.consumeResumeRoute);
  const consumeResumeScroll = useRecoveryStore((s) => s.consumeResumeScroll);

  // Resume exact last route after update restart or unexpected shutdown / power loss.
  useEffect(() => {
    if (!resumeRoute) return;
    const target = consumeResumeRoute();
    if (target && location.pathname === '/' && target !== '/') {
      navigate(target, { replace: true });
    }
  }, [resumeRoute, consumeResumeRoute, location.pathname, navigate]);

  // Restore exact scroll position after update restart once the target page finishes rendering.
  useEffect(() => {
    if (resumeScrollTop === null) return;
    const top = consumeResumeScroll();
    if (top === null || top <= 0) return;
    const applyScroll = () => {
      const mainEl = document.querySelector('main[data-scroll-container="main"]') as HTMLElement | null;
      if (mainEl) mainEl.scrollTop = top;
    };
    const raf = requestAnimationFrame(applyScroll);
    const t1 = setTimeout(applyScroll, 180);
    const t2 = setTimeout(applyScroll, 500);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [resumeScrollTop, consumeResumeScroll, location.pathname, location.search]);

  // Continuously save current route so update restart or power loss resumes right where user worked.
  useEffect(() => {
    scheduleSessionRouteSave(location.pathname + location.search);
  }, [location.pathname, location.search]);

  return null;
}

export function App() {
  const theme = useThemeStore((s) => s.theme);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  // Skip launch splash animation when returning straight from an intentional update restart.
  const [showSplash, setShowSplash] = useState(() => !hasPendingUpdateResume());
  const handleSplashDone = useCallback(() => setShowSplash(false), []);

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void initPersistenceBridge({
      getState: () => useDataStore.getState(),
      hydrateState: (data) => useDataStore.getState().hydrateFromDisk(data),
      setBackupsFromDisk: (metas) => useDataStore.getState().setBackupsFromDisk(metas),
    }).then((fn) => {
      cleanup = fn;
    });
    return () => {
      if (cleanup) cleanup();
    };
  }, []);

  useEffect(() => {
    // Defer silent update check until splash has exited so startup animation never stutters.
    if (showSplash) return;
    const initialTimer = setTimeout(() => {
      void checkForUpdates(true, true);
    }, 1200);
    // Live polling every 2 minutes while working (skips when window is minimized/hidden).
    const interval = setInterval(() => {
      void checkForUpdates(true);
    }, UPDATE_CHECK_INTERVAL_MS);
    // Instant check (with 45s cooldown) whenever user switches back to the app or reconnects.
    const onFocus = () => {
      void checkForUpdates(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates(true);
      }
    };
    const onOnline = () => {
      void checkForUpdates(true, true);
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [showSplash, checkForUpdates]);

  useEffect(() => {
    // Never parse/compile all lazy route chunks during the splash animation!
    if (showSplash) return;
    const timer = setTimeout(() => {
      preloadAllRoutesIdle();
    }, 250);
    return () => clearTimeout(timer);
  }, [showSplash]);

  return (
    <ErrorBoundary>
      {showSplash && <SplashScreen onDone={handleSplashDone} />}
      <div className={showSplash ? 'app-under-splash' : undefined}>
        <BrowserRouter>
          <RouteSessionTracker />
          <AppRouter />
        </BrowserRouter>
      </div>
    </ErrorBoundary>
  );
}
