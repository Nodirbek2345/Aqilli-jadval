import { BrowserRouter } from 'react-router-dom';
import { AppRouter } from './app/router';
import { useThemeStore } from './stores/useThemeStore';
import { useUpdateStore } from './stores/useUpdateStore';
import { useEffect } from 'react';

const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 soat

export function App() {
  const { theme } = useThemeStore();
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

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

  return (
    <BrowserRouter>
      <AppRouter />
    </BrowserRouter>
  );
}
