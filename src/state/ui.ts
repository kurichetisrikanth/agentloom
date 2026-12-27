import { z } from 'zod';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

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

type UiState = Saved & {
  view: View;
  focusMode: boolean;
  dialog: 'commands' | 'shortcuts' | 'projects' | 'rename' | null;
  setTheme: (theme: ThemeChoice) => void;
  setPanel: (name: PanelName, change: Partial<Saved[PanelName]>) => void;
  setView: (view: View) => void;
  setFocusMode: (on: boolean) => void;
  setDialog: (dialog: UiState['dialog']) => void;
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
      setTheme: (theme) => set({ theme }),
      setPanel: (name, change) => set((s) => ({ [name]: { ...s[name], ...change } })),
      setView: (view) => set({ view }),
      setFocusMode: (focusMode) => set({ focusMode }),
      setDialog: (dialog) => set({ dialog }),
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
