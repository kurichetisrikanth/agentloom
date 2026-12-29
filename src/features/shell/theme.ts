import { useEffect, useSyncExternalStore } from 'react';
import {
  type Design,
  isFramed,
  type Palette,
  type PanelName,
  type ThemeChoice,
  useUi,
} from '@/state/ui';

const query = () => window.matchMedia('(prefers-color-scheme: dark)');

export const paletteNames: Record<Palette, string> = {
  clear: 'Clear',
  paper: 'Paper',
  midnight: 'Midnight',
  contrast: 'High contrast',
};

export const designNames: Record<Design, string> = {
  soft: 'Soft',
  compact: 'Compact',
  glass: 'Glass',
  bento: 'Bento',
};

export function applyTheme(choice: ThemeChoice, palette: Palette, design: Design) {
  const dark = choice === 'dark' || (choice === 'system' && query().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.palette = palette;
  document.documentElement.dataset.design = design;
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
  const design = useUi((s) => s.design);
  useEffect(() => {
    const apply = () => applyTheme(theme, palette, design);
    apply();
    const media = query();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme, palette, design]);
}

const wide = () => window.matchMedia('(min-width: 900px)');
function onWide(notify: () => void) {
  const media = wide();
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}
/** Compact and Bento dock every panel, unless that would leave no room for the canvas. */
export function useDocked(name: PanelName) {
  const framed = useUi((s) => isFramed(s.design));
  const docked = useUi((s) => s[name].docked);
  const isWide = useSyncExternalStore(onWide, () => wide().matches);
  return framed ? isWide : docked;
}
