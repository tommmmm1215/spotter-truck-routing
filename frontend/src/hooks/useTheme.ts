import { useCallback, useEffect, useState } from 'react';
import type { Theme } from '../types';

const KEY = 'spotter-theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function initial(): Theme {
  const attr = document.documentElement.getAttribute('data-theme');
  return attr === 'dark' ? 'dark' : 'light';
}

/** Theme persisted in localStorage, falling back to (and following) the OS preference. */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(initial);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const mq = media();
    const onChange = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem(KEY)) setThemeState(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    localStorage.setItem(KEY, next);
    setThemeState(next);
  }, []);

  return { theme, setTheme };
}
