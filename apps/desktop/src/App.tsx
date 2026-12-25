import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { AppRouter, preloadAllRoutesIdle } from './app/router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SplashScreen } from './components/SplashScreen';
import { applyThemeClass, useThemeStore } from './stores/useThemeStore';
import { useUpdateStore } from './stores/useUpdateStore';
import { useDataStore } from './stores/useDataStore';
import {
  initPersistenceBridge,
  scheduleSessionRouteSave,
  useRecoveryStore,
} from './lib/persistenceBridge';

const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 soat

function RouteSessionTracker() {
  const location = useLocation();
  const navigate = useNavigate();
  const resumeRoute = useRecoveryStore((s) => s.resumeRoute);
  const consumeResumeRoute = useRecoveryStore((s) => s.consumeResumeRoute);

  // Resume exact last route after unexpected shutdown / power loss.
  useEffect(() => {
    if (!resumeRoute) return;
    const target = consumeResumeRoute();
    if (target && location.pathname === '/' && target !== '/') {
      navigate(target, { replace: true });
    }
  }, [resumeRoute, consumeResumeRoute, location.pathname, navigate]);

  // Continuously save current route so power loss can pick up right where user worked.
  useEffect(() => {
    scheduleSessionRouteSave(location.pathname + location.search);
  }, [location.pathname, location.search]);

  return null;
}

export function App() {
  const theme = useThemeStore((s) => s.theme);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  const [showSplash, setShowSplash] = useState(true);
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
    const timer = setTimeout(() => {
      void checkForUpdates(true);
    }, 2000);
    const interval = setInterval(() => {
      void checkForUpdates(true);
    }, UPDATE_CHECK_INTERVAL_MS);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [checkForUpdates]);

  useEffect(() => {
    preloadAllRoutesIdle();
  }, []);

  return (
    <ErrorBoundary>
      {showSplash && <SplashScreen onDone={handleSplashDone} />}
      <BrowserRouter>
        <RouteSessionTracker />
        <AppRouter />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
