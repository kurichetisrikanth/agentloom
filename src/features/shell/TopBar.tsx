import {
  Check,
  ChevronDown,
  Command,
  PanelLeft,
  PanelRight,
  Play,
  Redo2,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { DropdownMenu, Tabs } from 'radix-ui';
import type { ReactNode } from 'react';
import { useStore } from 'zustand';
import { cn } from '@/lib/utils';
import { type SaveStatus, useSave } from '@/state/autosave';
import { redo, undo, useProject } from '@/state/project';
import {
  type Design,
  designs,
  isFramed,
  type Palette,
  type PanelName,
  palettes,
  type ThemeChoice,
  useUi,
} from '@/state/ui';
import { createProject, download, openFile } from '../projects/commands';
import { openWalk } from '../walkthrough/Walkthrough';
import { IconButton } from './IconButton';
import { designNames, paletteNames, useDark } from './theme';

const entry =
  'flex h-9 cursor-default items-center gap-2 rounded-control px-3 outline-none data-[highlighted]:bg-raised';
const pill = 'floating flex h-9 items-center gap-2 px-3.5 font-medium hover:bg-raised';

const themes: [ThemeChoice, string][] = [
  ['system', 'Match system'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

function ProjectMenu() {
  const { theme, palette, design, setTheme, setPalette, setDesign, setDialog, setFocusMode } =
    useUi();
  const mode = useDark() ? 'dark' : 'light';
  const name = useProject((s) => s.project.name);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={pill}>
        <span className="max-w-52 truncate @max-[760px]:max-w-24">{name}</span>
        <ChevronDown size={14} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          className="floating panel-in z-20 max-h-(--radix-dropdown-menu-content-available-height) w-64 origin-top-left overflow-y-auto p-1.5"
        >
          <DropdownMenu.Item className={entry} onSelect={() => setDialog('projects')}>
            All projects
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={createProject}>
            New project
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={() => setDialog('templates')}>
            Start from a template
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={() => setDialog('rename')}>
            Rename
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={() => setDialog('settings')}>
            Project settings
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-3 my-1.5 h-px bg-line" />
          <DropdownMenu.Item className={entry} onSelect={() => setDialog('ai')}>
            Edit with AI
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={() => setDialog('import')}>
            Import Copilot files
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={openFile}>
            Open a project file
          </DropdownMenu.Item>
          <DropdownMenu.Item className={entry} onSelect={download}>
            Download project file
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-3 my-1.5 h-px bg-line" />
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
          <DropdownMenu.Label className="px-3 py-1 text-label text-muted">
            Design
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={design}
            onValueChange={(value) => setDesign(value as Design)}
          >
            {designs.map((value) => (
              <DropdownMenu.RadioItem key={value} value={value} className={entry}>
                {designNames[value]}
                <DropdownMenu.ItemIndicator className="ml-auto">
                  <Check size={15} aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Label className="px-3 pt-2.5 pb-1 text-label text-muted">
            Light or dark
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
          <DropdownMenu.Label className="px-3 pt-2.5 pb-1 text-label text-muted">
            Colour theme
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={palette}
            onValueChange={(value) => setPalette(value as Palette)}
          >
            {palettes.map((value) => (
              <DropdownMenu.RadioItem key={value} value={value} className={entry}>
                <span className="swatch" data-palette={value} data-theme={mode} aria-hidden />
                {paletteNames[value]}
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

const statusText: Record<SaveStatus, string> = {
  new: '',
  saving: 'Saving',
  saved: 'Saved',
  conflict: 'Not saved',
  failed: 'Not saved',
};

function History() {
  const canUndo = useStore(useProject.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useProject.temporal, (s) => s.futureStates.length > 0);
  const status = useSave((s) => s.status);
  return (
    <>
      <div className="floating flex h-9 items-center px-0.5">
        <IconButton label="Undo" icon={Undo2} disabled={!canUndo} onClick={undo} />
        <IconButton label="Redo" icon={Redo2} disabled={!canRedo} onClick={redo} />
      </div>
      <output className="text-label text-muted" aria-label="Save status" data-status={status}>
        {statusText[status]}
      </output>
    </>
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
  const framed = useUi((s) => isFramed(s.design));
  return (
    <header
      className={cn(
        'grid grid-cols-[1fr_auto_1fr] items-center gap-y-2 @max-[760px]:grid-cols-[1fr_auto]',
        framed
          ? 'al-bar border-b border-line bg-surface px-2 py-1.5'
          : 'pointer-events-none absolute inset-x-4 top-4 z-10 *:pointer-events-auto',
      )}
    >
      <div className="flex items-center gap-2 justify-self-start">
        <ProjectMenu />
        <div className="flex items-center gap-2 @max-[760px]:hidden">
          <History />
        </div>
      </div>
      <Tabs.List
        aria-label="View"
        className="floating flex h-9 p-[3px] @max-[760px]:order-last @max-[760px]:col-span-2 @max-[760px]:justify-self-center"
      >
        {(['design', 'files', 'overview'] as const).map((view) => (
          <Tabs.Trigger
            key={view}
            value={view}
            className="rounded-pill px-3.5 text-muted capitalize hover:text-text data-[state=active]:bg-raised data-[state=active]:font-semibold data-[state=active]:text-text"
          >
            {view}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <div className="flex gap-2 justify-self-end">
        <button
          type="button"
          // On a phone there is no room for it. The project menu has it too.
          className={cn(pill, '@max-[480px]:hidden')}
          aria-label="Edit with AI"
          onClick={() => setDialog('ai')}
        >
          <Sparkles size={15} aria-hidden />
          <span className="hidden @min-[1160px]:inline">Edit with AI</span>
        </button>
        <button type="button" className={pill} aria-label="Walk through" onClick={openWalk}>
          <Play size={15} aria-hidden />
          <span className="hidden @min-[1290px]:inline">Walk through</span>
        </button>
        <button
          type="button"
          className={pill}
          aria-label="Commands"
          onClick={() => setDialog('commands')}
        >
          <Command size={15} aria-hidden />
          <span className="hidden @min-[1060px]:inline">Commands</span>
        </button>
        <button
          type="button"
          className="h-9 rounded-pill bg-accent px-4.5 font-semibold text-on-accent"
          onClick={() => setDialog('export')}
        >
          Export
        </button>
      </div>
    </header>
  );
}
