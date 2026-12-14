'use client';

import { createContext, useContext, useEffect, useCallback, useSyncExternalStore, ReactNode } from 'react';

type Theme = 'light' | 'dark';

interface DarkModeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const DarkModeContext = createContext<DarkModeContextType | undefined>(undefined);
const themeListeners = new Set<() => void>();
let memoryFallbackTheme: Theme | null = null;

function getSystemTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getStoredTheme(): Theme | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return null;
  } catch {
    return memoryFallbackTheme;
  }
}

function syncThemeToDom(resolvedTheme: Theme, storedTheme: Theme | null) {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.classList.remove('light', 'dark');
  html.classList.add(resolvedTheme);

  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', storedTheme ?? 'light dark');
  }
}

function subscribeTheme(listener: () => void) {
  themeListeners.add(listener);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === 'theme' || e.key === null) {
      syncThemeToDom(getThemeSnapshot(), getStoredTheme());
      listener();
    }
  };
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  mql.addEventListener('change', listener);
  window.addEventListener('storage', handleStorage);
  return () => {
    themeListeners.delete(listener);
    mql.removeEventListener('change', listener);
    window.removeEventListener('storage', handleStorage);
  };
}

function getThemeSnapshot(): Theme {
  if (typeof window === 'undefined') return 'light';
  return getStoredTheme() ?? getSystemTheme();
}

export function DarkModeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    () => 'light' as Theme,
  );

  useEffect(() => {
    syncThemeToDom(theme, getStoredTheme());
    document.body.style.backgroundColor = '';
    document.body.style.color = '';
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const current = getThemeSnapshot();
    const newTheme: Theme = current === 'light' ? 'dark' : 'light';
    const systemTheme = getSystemTheme();
    const isSystemDefault = newTheme === systemTheme;

    try {
      if (isSystemDefault) {
        localStorage.removeItem('theme');
      } else {
        localStorage.setItem('theme', newTheme);
      }
      memoryFallbackTheme = null;
    } catch {
      memoryFallbackTheme = isSystemDefault ? null : newTheme;
    }

    syncThemeToDom(newTheme, isSystemDefault ? null : newTheme);
    themeListeners.forEach((listener) => listener());
  }, []);

  return (
    <DarkModeContext.Provider value={{ theme, toggleTheme }}>{children}</DarkModeContext.Provider>
  );
}

export function useDarkMode() {
  const context = useContext(DarkModeContext);
  if (!context) {
    throw new Error('useDarkMode must be used within DarkModeProvider');
  }
  return context;
}
