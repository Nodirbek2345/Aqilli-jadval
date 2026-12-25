import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@tauri-apps/api/core';

export type AppTheme = 'light' | 'dark' | 'crystal';

const THEME_META_COLORS: Record<AppTheme, string> = {
  light: '#dee8f2',
  dark: '#232b34',
  crystal: '#c6d7e5',
};

function syncNativeWindowTheme(theme: AppTheme) {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
  void invoke('set_window_theme', { theme }).catch(() => {
    // Ignore outside desktop runtime or before command bridge is ready.
  });
}

export function applyThemeClass(theme: AppTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('crystal', theme === 'crystal');
  root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = THEME_META_COLORS[theme] ?? THEME_META_COLORS.light;

  syncNativeWindowTheme(theme);
}

const THEME_CYCLE: Record<AppTheme, AppTheme> = {
  light: 'dark',
  dark: 'crystal',
  crystal: 'light',
};

interface ThemeState {
  theme: AppTheme;
  toggleTheme: () => void;
  setTheme: (theme: AppTheme) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'light',
      toggleTheme: () =>
        set((state) => {
          const newTheme = THEME_CYCLE[state.theme] ?? 'light';
          applyThemeClass(newTheme);
          return { theme: newTheme };
        }),
      setTheme: (theme) => {
        applyThemeClass(theme);
        set({ theme });
      },
    }),
    {
      name: 'theme-storage',
      onRehydrateStorage: () => (state) => {
        if (state?.theme) {
          applyThemeClass(state.theme);
        }
      },
    }
  )
);
