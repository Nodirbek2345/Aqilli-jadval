import { BrowserRouter } from 'react-router-dom';
import { AppRouter } from './app/router';
import { useThemeStore } from './stores/useThemeStore';
import { useEffect } from 'react';

export function App() {
  const { theme } = useThemeStore();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  return (
    <BrowserRouter>
      <AppRouter />
    </BrowserRouter>
  );
}
