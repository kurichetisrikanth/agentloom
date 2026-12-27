import { useEffect } from 'react';
import { useUi } from '@/state/ui';
import { itemKinds } from '../items';

export const mod = /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl';

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest('input, textarea, [contenteditable="true"]');

export function useShortcuts() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const ui = useUi.getState();
      const withMod = event.metaKey || event.ctrlKey;
      if (withMod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        ui.setDialog(ui.dialog === 'commands' ? null : 'commands');
        return;
      }
      if (ui.dialog) return;
      if (withMod && event.key === '\\') {
        event.preventDefault();
        ui.setFocusMode(!ui.focusMode);
        return;
      }
      if (withMod || event.altKey || event.defaultPrevented || isTyping(event.target)) return;
      if (event.key === 'Escape' && ui.focusMode) ui.setFocusMode(false);
      if (event.key === '?') ui.setDialog('shortcuts');
      const kind = itemKinds[Number(event.key) - 1];
      if (kind && !ui.focusMode) ui.pick(kind);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
