import { Check, ChevronDown, Command, PanelLeft, PanelRight } from 'lucide-react';
import { DropdownMenu, Tabs } from 'radix-ui';
import type { ReactNode } from 'react';
import { type PanelName, type ThemeChoice, useUi } from '@/state/ui';

const entry =
  'flex h-9 cursor-default items-center gap-2 rounded-xl px-3 outline-none data-[highlighted]:bg-raised';
const pill = 'floating flex h-9 items-center gap-2 px-3.5 font-medium hover:bg-raised';

const themes: [ThemeChoice, string][] = [
  ['system', 'Match system'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

function ProjectMenu() {
  const { theme, setTheme, setDialog, setFocusMode } = useUi();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={pill}>
        Untitled project <ChevronDown size={14} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          className="floating panel-in z-20 w-64 origin-top-left p-1.5"
        >
          <DropdownMenu.Item className={entry} onSelect={() => setDialog('commands')}>
            Command menu
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={() => setFocusMode(true)}>
            Focus mode
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={() => setDialog('shortcuts')}>
            Keyboard shortcuts
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} asChild>
            <a href="#/components">Node gallery</a>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-3 my-1.5 h-px bg-line" />
          <DropdownMenu.Label className="px-3 py-1 text-[13px] text-muted">
            Theme
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={theme}
            onValueChange={(value) => setTheme(value as ThemeChoice)}
          >
            {themes.map(([value, label]) => (
              <DropdownMenu.RadioItem key={value} value={value} className={entry}>
                {label}
                <DropdownMenu.ItemIndicator className="ml-auto">
                  <Check size={15} aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function OpenPanel({ name, children }: { name: PanelName; children: ReactNode }) {
  const open = useUi((s) => s[name].open);
  const setPanel = useUi((s) => s.setPanel);
  const Icon = name === 'library' ? PanelLeft : PanelRight;
  if (open) return null;
  return (
    <button
      type="button"
      id={`open-${name}`}
      className={pill}
      onClick={() => setPanel(name, { open: true })}
    >
      <Icon size={16} aria-hidden /> {children}
    </button>
  );
}

export function TopBar() {
  const setDialog = useUi((s) => s.setDialog);
  return (
    <header className="pointer-events-none absolute inset-x-4 top-4 z-10 grid grid-cols-[1fr_auto_1fr] items-center *:pointer-events-auto">
      <div className="justify-self-start">
        <ProjectMenu />
      </div>
      <Tabs.List aria-label="View" className="floating flex h-9 p-[3px]">
        {(['design', 'files', 'overview'] as const).map((view) => (
          <Tabs.Trigger
            key={view}
            value={view}
            className="rounded-full px-3.5 text-muted capitalize hover:text-text data-[state=active]:bg-raised data-[state=active]:font-semibold data-[state=active]:text-text"
          >
            {view}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <div className="flex gap-2 justify-self-end">
        <button type="button" className={pill} onClick={() => setDialog('commands')}>
          <Command size={15} aria-hidden /> Commands
        </button>
        <button
          type="button"
          disabled
          title="There is nothing to export yet"
          className="h-9 rounded-full bg-accent px-4.5 font-semibold text-on-accent disabled:opacity-45"
        >
          Export
        </button>
      </div>
    </header>
  );
}
