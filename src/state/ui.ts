import { z } from 'zod';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { At } from '@/core/edit/fields';

const panelSchema = z.object({ open: z.boolean(), docked: z.boolean() });
/** The colour themes. Each has a light and a dark version. */
export const palettes = ['clear', 'paper', 'midnight', 'contrast'] as const;
const savedSchema = z.object({
  theme: z.enum(['system', 'light', 'dark']),
  /** Missing in older saved settings. The rest of them stays valid. */
  palette: z.enum(palettes).catch('clear'),
  library: panelSchema,
  inspector: panelSchema,
});

export type ThemeChoice = z.infer<typeof savedSchema>['theme'];
export type Palette = (typeof palettes)[number];
export type PanelName = 'library' | 'inspector';
export type View = 'design' | 'files' | 'overview';
type Saved = z.infer<typeof savedSchema>;

export type TextField = { at: At; field: string; label: string };

type UiState = Saved & {
  view: View;
  focusMode: boolean;
  dialog:
    | 'commands'
    | 'shortcuts'
    | 'projects'
    | 'rename'
    | 'settings'
    | 'export'
    | 'import'
    | 'templates'
    | 'ai'
    | 'text'
    | null;
  /** Whether the overview shows long texts, such as the role of an agent. */
  overviewTexts: boolean;
  setOverviewTexts: (on: boolean) => void;
  /** Whether the list of problems is open. */
  problems: boolean;
  /** The field that is open in the large text editor. */
  text: TextField | null;
  setTheme: (theme: ThemeChoice) => void;
  setPalette: (palette: Palette) => void;
  setPanel: (name: PanelName, change: Partial<Saved[PanelName]>) => void;
  setView: (view: View) => void;
  setFocusMode: (on: boolean) => void;
  setDialog: (dialog: UiState['dialog']) => void;
  setProblems: (open: boolean) => void;
  openText: (text: TextField) => void;
};

/** Window layout and preferences only. Project changes never go through this store. */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: 'system',
      palette: 'clear',
      library: { open: false, docked: false },
      inspector: { open: true, docked: false },
      view: 'design',
      focusMode: false,
      dialog: null,
      overviewTexts: true,
      setOverviewTexts: (overviewTexts) => set({ overviewTexts }),
      problems: false,
      text: null,
      setTheme: (theme) => set({ theme }),
      setPalette: (palette) => set({ palette }),
      setPanel: (name, change) => set((s) => ({ [name]: { ...s[name], ...change } })),
      setView: (view) => set({ view }),
      setFocusMode: (focusMode) => set({ focusMode }),
      setDialog: (dialog) => set({ dialog }),
      setProblems: (problems) => set({ problems }),
      openText: (text) => set({ text, dialog: 'text' }),
    }),
    {
      name: 'agentloom-ui',
      partialize: ({ theme, palette, library, inspector }): Saved => ({
        theme,
        palette,
        library,
        inspector,
      }),
      merge: (saved, current) => {
        const parsed = savedSchema.safeParse(saved);
        return parsed.success ? { ...current, ...parsed.data } : current;
      },
    },
  ),
);
