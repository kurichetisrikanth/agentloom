import { useEffect, useSyncExternalStore } from 'react';
import { type Palette, type ThemeChoice, useUi } from '@/state/ui';

const query = () => window.matchMedia('(prefers-color-scheme: dark)');

export const paletteNames: Record<Palette, string> = {
  clear: 'Clear',
  paper: 'Paper',
  midnight: 'Midnight',
  contrast: 'High contrast',
};

export function applyTheme(choice: ThemeChoice, palette: Palette) {
  const dark = choice === 'dark' || (choice === 'system' && query().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.palette = palette;
}

function onChange(notify: () => void) {
  const watcher = new MutationObserver(notify);
  watcher.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => watcher.disconnect();
}
/** Whether the app is dark right now, also when it follows the system. */
export const useDark = () =>
  useSyncExternalStore(onChange, () => document.documentElement.dataset.theme === 'dark');

export function useTheme() {
  const theme = useUi((s) => s.theme);
  const palette = useUi((s) => s.palette);
  useEffect(() => {
    const apply = () => applyTheme(theme, palette);
    apply();
    const media = query();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme, palette]);
}
