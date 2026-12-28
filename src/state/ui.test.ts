import { beforeEach, expect, it } from 'vitest';
import { useUi } from './ui';

const initial = useUi.getInitialState();
beforeEach(() => {
  localStorage.clear();
  useUi.setState(initial, true);
});

it('remembers panels and theme, but not focus mode', async () => {
  useUi.getState().setPanel('library', { open: true, docked: true });
  useUi.getState().setTheme('dark');
  useUi.getState().setPalette('midnight');
  useUi.getState().setFocusMode(true);
  const saved = localStorage.getItem('agentloom-ui') ?? '';
  useUi.setState(initial, true);
  localStorage.setItem('agentloom-ui', saved);
  await useUi.persist.rehydrate();
  expect(useUi.getState().library).toEqual({ open: true, docked: true });
  expect(useUi.getState().theme).toBe('dark');
  expect(useUi.getState().palette).toBe('midnight');
  expect(useUi.getState().focusMode).toBe(false);
});

it('ignores saved data it does not understand', async () => {
  localStorage.setItem('agentloom-ui', '{"state":{"theme":"neon","library":7},"version":0}');
  await useUi.persist.rehydrate();
  expect(useUi.getState().theme).toBe('system');
  expect(useUi.getState().library).toEqual({ open: false, docked: false });
});

it.each(['', '"palette":"neon",'])('keeps older settings with palette %j', async (palette) => {
  const panels = '"library":{"open":true,"docked":true},"inspector":{"open":true,"docked":false}';
  localStorage.setItem(
    'agentloom-ui',
    `{"state":{"theme":"dark",${palette}${panels}},"version":0}`,
  );
  await useUi.persist.rehydrate();
  expect(useUi.getState()).toMatchObject({ theme: 'dark', palette: 'clear' });
  expect(useUi.getState().library).toEqual({ open: true, docked: true });
});
