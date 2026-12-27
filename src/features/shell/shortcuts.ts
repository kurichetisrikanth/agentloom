import { useEffect } from 'react';
import { select, useCanvas } from '@/state/canvas';
import { isInSubflow, redo, undo } from '@/state/project';
import { useUi } from '@/state/ui';
import { isWalking, leaveWalk } from '@/state/walk';
import {
  addItem,
  copySelection,
  type Direction,
  deleteSelection,
  duplicateSelection,
  fit,
  groupSelection,
  leaveSubflow,
  nudge,
  openAttach,
  openConnect,
  openSelected,
  pasteText,
  selectAll,
  step,
  tidyLayout,
  ungroupSelection,
} from '../canvas/commands';
import { focusInspector } from '../inspector/focus';
import { itemKinds } from '../items';
import { openWalk, walkKey } from '../walkthrough/Walkthrough';

export const mod = /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl';

const closest = (target: EventTarget | null, selector: string) =>
  target instanceof Element ? target.closest(selector) : null;
const isTyping = (target: EventTarget | null) =>
  !!closest(target, 'input, textarea, select, [contenteditable="true"]');
/** Menus and dialogs handle their own keys. */
const isElsewhere = (target: EventTarget | null) =>
  !!closest(target, '[role="dialog"], [role="menu"]');

/** In Files, keys belong to the canvas only when it has the focus. */
const isCanvasKey = (target: EventTarget | null) => {
  const { view, focusMode } = useUi.getState();
  if (view === 'design' || focusMode) return true;
  return view === 'files' && (target === document.body || !!closest(target, '.react-flow'));
};

const arrows: Record<string, [Direction, number, number]> = {
  ArrowLeft: ['left', -1, 0],
  ArrowRight: ['right', 1, 0],
  ArrowUp: ['up', 0, -1],
  ArrowDown: ['down', 0, 1],
};

function withModifier(event: KeyboardEvent): (() => void) | undefined {
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? redo : undo;
  if (key === 'g') return event.shiftKey ? ungroupSelection : groupSelection;
  if (event.shiftKey) return;
  if (key === 'y') return redo;
  if (key === 'd') return duplicateSelection;
  if (key === 'a') return selectAll;
}

function plain(event: KeyboardEvent): (() => void) | undefined {
  const { key, shiftKey, target } = event;
  const arrow = arrows[key];
  if (arrow) {
    if (closest(target, '[role="tablist"]')) return;
    const [direction, x, y] = arrow;
    return shiftKey ? () => nudge(x * 24, y * 24) : () => step(direction);
  }
  if (key === 'Delete' || key === 'Backspace') return deleteSelection;
  if (shiftKey) return key.toLowerCase() === 'l' ? tidyLayout : undefined;
  if (key === 'a') return openAttach;
  if (key === 'c') return openConnect;
  if (key === 'g') return () => addItem({ kind: 'gate' });
  if (key === 'f') return fit;
  if (key === 'o') return openSelected;
  if (key === 'w') return openWalk;
  const kind = itemKinds[Number(key) - 1];
  if (kind) return () => addItem({ kind });
}

function onKey(event: KeyboardEvent) {
  const ui = useUi.getState();
  const mainKey = event.metaKey || event.ctrlKey;
  const run = (action: (() => void) | undefined) => {
    if (!action) return;
    event.preventDefault();
    action();
  };
  if (mainKey && event.key.toLowerCase() === 'k') {
    return run(() => ui.setDialog(ui.dialog === 'commands' ? null : 'commands'));
  }
  if (ui.dialog || isElsewhere(event.target)) return;
  if (mainKey && event.key === '\\') return run(() => ui.setFocusMode(!ui.focusMode));
  if (event.altKey || event.defaultPrevented || isTyping(event.target)) return;
  if (!mainKey && event.key === '?') return run(() => ui.setDialog('shortcuts'));
  if (isWalking()) {
    if (event.key === 'Escape') return leaveWalk();
    return mainKey || event.shiftKey ? undefined : run(walkKey(event));
  }
  if (event.key === 'Escape') {
    const { nodes, edges } = useCanvas.getState();
    if (nodes.length + edges.length > 0) return select([]);
    if (ui.focusMode) return ui.setFocusMode(false);
    if (isInSubflow()) leaveSubflow();
    return;
  }
  if (!isCanvasKey(event.target)) return;
  run(mainKey ? withModifier(event) : plain(event));
}

/** Enter selects a focused step first. On a step that is already selected, it goes to the inspector. */
function onEnter(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.metaKey || event.ctrlKey || useUi.getState().dialog) return;
  const line = closest(event.target, '.react-flow__edge')?.getAttribute('data-id');
  if (line) {
    event.preventDefault();
    return select([], [line]);
  }
  const { nodes } = useCanvas.getState();
  const [id] = nodes;
  const focused = event.target instanceof HTMLElement ? event.target : null;
  const step = focused?.classList.contains('react-flow__node') ? focused.dataset.id : undefined;
  if (step && !nodes.includes(step)) {
    event.preventDefault();
    event.stopPropagation();
    return select([step]);
  }
  const onNode = step !== undefined && step === id;
  if (nodes.length !== 1 || !(onNode || focused === document.body)) return;
  event.preventDefault();
  event.stopPropagation();
  focusInspector();
}

const isCanvasTarget = (event: ClipboardEvent) =>
  !isWalking() &&
  !isTyping(event.target) &&
  !isElsewhere(event.target) &&
  isCanvasKey(event.target) &&
  !window.getSelection()?.toString();

function onCopy(event: ClipboardEvent) {
  const text = isCanvasTarget(event) && copySelection();
  if (!text) return;
  event.clipboardData?.setData('text/plain', text);
  event.preventDefault();
  if (event.type === 'cut') deleteSelection();
}

function onPaste(event: ClipboardEvent) {
  if (!isCanvasTarget(event)) return;
  if (pasteText(event.clipboardData?.getData('text/plain') ?? '')) event.preventDefault();
}

export function useShortcuts() {
  useEffect(() => {
    window.addEventListener('keydown', onEnter, true);
    window.addEventListener('keydown', onKey);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onEnter, true);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, []);
}

export const shortcuts = [
  ['Add an item from the dock', '1 to 9'],
  ['Move between steps', 'Arrow keys'],
  ['Move the selection', 'Shift + arrows'],
  ['Edit the selected item', 'Enter'],
  ['Attach to the selected agent', 'A'],
  ['Connect to another step', 'C'],
  ['Add a gate on the selected line', 'G'],
  ['Open a sub-flow, or collapse a group', 'O'],
  ['Leave a sub-flow', 'Escape'],
  ['Group, ungroup', `${mod} G, ${mod} Shift G`],
  ['Undo', `${mod} Z`],
  ['Redo', `${mod} Shift Z`],
  ['Copy, cut, paste', `${mod} C, X, V`],
  ['Duplicate', `${mod} D`],
  ['Delete', 'Delete'],
  ['Select everything', `${mod} A`],
  ['Select an area', 'Shift + drag'],
  ['Tidy layout', 'Shift L'],
  ['Fit to view', 'F'],
  ['Walk through the workflow', 'W'],
  ['Next step, or back, in a walkthrough', '→, ←'],
  ['Choose a branch in a walkthrough', '1 to 9'],
  ['Command menu', `${mod} K`],
  ['Focus mode', `${mod} \\`],
  ['This list', '?'],
];
