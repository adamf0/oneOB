import { useCallback, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';

function readInitialTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem('color-scheme');
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // Ignore storage restriction.
  }
  const attr = document.documentElement.dataset.theme;
  return attr === 'dark' ? 'dark' : 'light';
}

function applyTheme(mode: ThemeMode): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', mode);
  }
  document.documentElement.dataset.theme = mode;
}

export function useTheme(): { theme: ThemeMode; toggleTheme: () => void } {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === 'color-scheme' && (ev.newValue === 'light' || ev.newValue === 'dark')) {
        setTheme(ev.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem('color-scheme', next);
      } catch {
        // Theme still applies in memory if storage is blocked.
      }
      applyTheme(next);
      return next;
    });
  }, []);

  return { theme, toggleTheme };
}
