import { useEffect } from 'react';
import { type ThemeChoice, useUi } from '@/state/ui';

const query = () => window.matchMedia('(prefers-color-scheme: dark)');

export function applyTheme(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && query().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function useTheme() {
  const theme = useUi((s) => s.theme);
  useEffect(() => {
    const apply = () => applyTheme(theme);
    apply();
    const media = query();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}
