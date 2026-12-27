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
  /** The dock item being described in the inspector. */
  picked: string | null;
  dialog: 'commands' | 'shortcuts' | null;
  setTheme: (theme: ThemeChoice) => void;
  setPanel: (name: PanelName, change: Partial<Saved[PanelName]>) => void;
  setView: (view: View) => void;
  setFocusMode: (on: boolean) => void;
  pick: (kind: string) => void;
  setDialog: (dialog: UiState['dialog']) => void;
};

/** Window layout and preferences only. Project changes never go through this store. */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: 'system',
      library: { open: false, docked: false },
      inspector: { open: false, docked: false },
      view: 'design',
      focusMode: false,
      picked: null,
      dialog: null,
      setTheme: (theme) => set({ theme }),
      setPanel: (name, change) => set((s) => ({ [name]: { ...s[name], ...change } })),
      setView: (view) => set({ view }),
      setFocusMode: (focusMode) => set({ focusMode }),
      pick: (picked) =>
        set((s) => ({ picked, view: 'design', inspector: { ...s.inspector, open: true } })),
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
