import { useSyncExternalStore } from 'react';
import { Gallery } from './features/gallery/Gallery';
import { Shell } from './features/shell/Shell';
import { useTheme } from './features/shell/theme';

const onHash = (notify: () => void) => {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
};

export function App() {
  useTheme();
  const hash = useSyncExternalStore(onHash, () => window.location.hash);
  return hash === '#/components' ? <Gallery /> : <Shell />;
}
