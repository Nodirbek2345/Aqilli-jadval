import { create } from 'zustand';
import { flushSync } from 'react-dom';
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

let switchId = 0;

/**
 * Mavzuni bitta silliq "crossfade" bilan almashtiradi. O'tish paytida elementlarning
 * alohida CSS transition'lari o'chiriladi, aks holda har biri o'z tezligida ranglanadi.
 */
function switchTheme(theme: AppTheme, commit: () => void) {
  const update = () => {
    applyThemeClass(theme);
    flushSync(commit); // React ham shu kadrning ichida yangilansin
  };
  if (typeof document === 'undefined') return commit();

  const root = document.documentElement;
  const id = ++switchId;
  const done = () => {
    // Ketma-ket bosilganda faqat oxirgi o'tish klassni olib tashlaydi
    if (id === switchId) root.classList.remove('theme-switching');
  };
  root.classList.add('theme-switching');

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
  };
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (doc.startViewTransition && !reducedMotion) {
    try {
      const transition = doc.startViewTransition(update);
      transition.ready.catch(() => {}); // keyingi bosish bu o'tishni bekor qilishi mumkin
      void transition.finished.finally(done);
    } catch {
      update();
      requestAnimationFrame(() => requestAnimationFrame(done));
    }
  } else {
    update();
    requestAnimationFrame(() => requestAnimationFrame(done));
  }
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
    (set, get) => ({
      theme: 'light',
      toggleTheme: () => {
        const next = THEME_CYCLE[get().theme] ?? 'light';
        switchTheme(next, () => set({ theme: next }));
      },
      setTheme: (theme) => {
        if (theme === get().theme) return;
        switchTheme(theme, () => set({ theme }));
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
