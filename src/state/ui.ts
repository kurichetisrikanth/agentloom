import { z } from 'zod';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { At } from '@/core/edit/fields';

const panelSchema = z.object({ open: z.boolean(), docked: z.boolean() });
const savedSchema = z.object({
  theme: z.enum(['system', 'light', 'dark']),
  library: panelSchema,
  inspector: panelSchema,
});

export type ThemeChoice = z.infer<typeof savedSchema>['theme'];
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
      setPanel: (name, change) => set((s) => ({ [name]: { ...s[name], ...change } })),
      setView: (view) => set({ view }),
      setFocusMode: (focusMode) => set({ focusMode }),
      setDialog: (dialog) => set({ dialog }),
      setProblems: (problems) => set({ problems }),
      openText: (text) => set({ text, dialog: 'text' }),
    }),
    {
      name: 'agentloom-ui',
      partialize: ({ theme, library, inspector }): Saved => ({ theme, library, inspector }),
      merge: (saved, current) => {
        const parsed = savedSchema.safeParse(saved);
        return parsed.success ? { ...current, ...parsed.data } : current;
      },
    },
  ),
);
