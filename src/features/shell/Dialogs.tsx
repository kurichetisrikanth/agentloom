import { Command } from 'cmdk';
import { Group, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { type ReactNode, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useAi } from '@/state/ai';
import { canvasIds, selectAndFocus, useCanvas } from '@/state/canvas';
import { endTyping, redo, undo, useOpenFlow, useShown } from '@/state/project';
import { designs, palettes, useUi, type View } from '@/state/ui';
import { EditWithAi } from '../ai-edit/EditWithAi';
import { ReviewChanges } from '../ai-edit/ReviewChanges';
import {
  addItem,
  deleteSelection,
  duplicateSelection,
  fit,
  groupSelection,
  leaveSubflow,
  openAttach,
  openConnect,
  openSelected,
  selectAll,
  tidyLayout,
  ungroupSelection,
} from '../canvas/commands';
import { describeItem, itemKindOf } from '../canvas/describe';
import { TextEditor } from '../editor/TextEditor';
import { ExportProject } from '../export/ExportProject';
import { ImportProject } from '../import/ImportProject';
import { editWorkflow } from '../inspector/focus';
import { hueOf, itemKinds, items } from '../items';
import {
  createProject,
  download,
  openFile,
  resolveIncoming,
  useIncoming,
} from '../projects/commands';
import { ProjectList, primary, RenameProject, secondary } from '../projects/ProjectDialogs';
import { ProjectSettings } from '../projects/ProjectSettings';
import { Templates } from '../templates/Templates';
import { openWalk } from '../walkthrough/Walkthrough';
import { IconButton } from './IconButton';
import { shortcuts } from './shortcuts';
import { designNames, paletteNames } from './theme';

const overlay = 'fixed inset-0 z-30 bg-black/35';
const row =
  'flex h-10 cursor-default items-center gap-3 rounded-control px-3 data-[selected=true]:bg-raised';
const heading =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-label [&_[cmdk-group-heading]]:text-muted';

function CommandMenu() {
  const ui = useUi();
  const project = useShown((shown) => shown);
  const inSubflow = useOpenFlow((s) => s.flowId !== null);
  const selected = useCanvas((s) => s.nodes.length + s.edges.length > 0);
  const run = (action: () => void) => () => {
    ui.setDialog(null);
    // After the dialog has closed and given focus back.
    setTimeout(action);
  };
  const onCanvas = (action: () => void) =>
    run(() => {
      ui.setView('design');
      action();
    });
  const command = (text: string, action: () => void) => (
    <Command.Item key={text} className={row} onSelect={action}>
      {text}
    </Command.Item>
  );
  const view = (name: View) => run(() => ui.setView(name));
  const toggle = (name: 'library' | 'inspector') =>
    run(() => ui.setPanel(name, { open: !ui[name].open }));
  return (
    <Command label="Command menu">
      <Command.Input
        autoFocus
        placeholder="Find an item or a command"
        className="h-13 w-full border-b border-line bg-transparent px-5 text-lead outline-none placeholder:text-muted"
      />
      <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto p-2 pt-0">
        <Command.Empty className="p-5 text-muted">Nothing matches. Try another word.</Command.Empty>
        <Command.Group heading="Add" className={heading}>
          {itemKinds
            .filter((kind) => kind !== 'subflow' || !inSubflow)
            .map((kind) => {
              const { icon: Icon, label } = items[kind];
              return (
                <Command.Item
                  key={kind}
                  className={row}
                  onSelect={onCanvas(() => addItem({ kind }))}
                >
                  <Icon size={18} aria-hidden style={{ color: hueOf(kind) }} /> {label}
                </Command.Item>
              );
            })}
        </Command.Group>
        <Command.Group heading="Find on the canvas" className={heading}>
          {canvasIds(project).flatMap((id) => {
            const item = describeItem(project, id);
            if (!item || item.kind === 'start' || item.kind === 'end') return [];
            const kind = itemKindOf(item.kind);
            const Icon = kind ? items[kind].icon : Group;
            return [
              <Command.Item
                key={id}
                value={`${item.title} ${id}`}
                className={row}
                onSelect={onCanvas(() => selectAndFocus(id))}
              >
                <Icon
                  size={18}
                  aria-hidden
                  style={{ color: kind ? hueOf(kind) : 'var(--muted)' }}
                />
                <span className="truncate">{item.title}</span>
              </Command.Item>,
            ];
          })}
        </Command.Group>
        <Command.Group heading="Edit" className={heading}>
          {command('Undo', run(undo))}
          {command('Redo', run(redo))}
          {command('Tidy layout', onCanvas(tidyLayout))}
          {command('Fit to view', onCanvas(fit))}
          {inSubflow && command('Back to the main workflow', onCanvas(leaveSubflow))}
          {command('Select everything', onCanvas(selectAll))}
          {selected && (
            <>
              {command('Attach', onCanvas(openAttach))}
              {command('Connect', onCanvas(openConnect))}
              {command('Group selection', onCanvas(groupSelection))}
              {command('Ungroup', onCanvas(ungroupSelection))}
              {command('Open sub-flow, or collapse group', onCanvas(openSelected))}
              {command('Duplicate selection', onCanvas(duplicateSelection))}
              {command('Delete selection', onCanvas(deleteSelection))}
            </>
          )}
        </Command.Group>
        <Command.Group heading="Project" className={heading}>
          {command('All projects', () => ui.setDialog('projects'))}
          {command('New project', run(createProject))}
          {command('Rename project', () => ui.setDialog('rename'))}
          {command('Project settings', () => ui.setDialog('settings'))}
          {command('Export', () => ui.setDialog('export'))}
          {command('Walk through the workflow', run(openWalk))}
          {command('Edit the workflow name and description', onCanvas(editWorkflow))}
          {command('Start from a template', () => ui.setDialog('templates'))}
          {command('Edit with AI', () => ui.setDialog('ai'))}
          {command('Import Copilot files', () => ui.setDialog('import'))}
          {command('Open a project file', run(openFile))}
          {command('Download project file', run(download))}
        </Command.Group>
        <Command.Group heading="View" className={heading}>
          <Command.Item className={row} onSelect={view('design')}>
            Go to Design
          </Command.Item>
          <Command.Item className={row} onSelect={view('files')}>
            Go to Files
          </Command.Item>
          <Command.Item className={row} onSelect={view('overview')}>
            Go to Overview
          </Command.Item>
          <Command.Item
            className={row}
            onSelect={onCanvas(() => {
              ui.setProblems(true);
              document.getElementById('open-problems')?.focus();
            })}
          >
            Show problems
          </Command.Item>
          <Command.Item className={row} onSelect={toggle('library')}>
            {ui.library.open ? 'Close library' : 'Open library'}
          </Command.Item>
          <Command.Item className={row} onSelect={toggle('inspector')}>
            {ui.inspector.open ? 'Close inspector' : 'Open inspector'}
          </Command.Item>
          <Command.Item className={row} onSelect={run(() => ui.setFocusMode(!ui.focusMode))}>
            {ui.focusMode ? 'Leave focus mode' : 'Focus mode'}
          </Command.Item>
        </Command.Group>
        <Command.Group heading="Design and theme" className={heading}>
          <Command.Item className={row} onSelect={run(() => ui.setTheme('system'))}>
            Match system theme
          </Command.Item>
          <Command.Item className={row} onSelect={run(() => ui.setTheme('light'))}>
            Light theme
          </Command.Item>
          <Command.Item className={row} onSelect={run(() => ui.setTheme('dark'))}>
            Dark theme
          </Command.Item>
          {designs.map((design) =>
            command(
              `${designNames[design]} design`,
              run(() => ui.setDesign(design)),
            ),
          )}
          {palettes.map((palette) =>
            command(
              `${paletteNames[palette]} colour theme`,
              run(() => ui.setPalette(palette)),
            ),
          )}
        </Command.Group>
        <Command.Group heading="Help" className={heading}>
          <Command.Item className={row} onSelect={() => ui.setDialog('shortcuts')}>
            Keyboard shortcuts
          </Command.Item>
        </Command.Group>
      </Command.List>
    </Command>
  );
}

function Titled({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <Dialog.Title className="text-heading font-semibold">{title}</Dialog.Title>
        <Dialog.Close asChild>
          <IconButton label="Close" icon={X} />
        </Dialog.Close>
      </div>
      {children}
    </div>
  );
}

function ShortcutList() {
  return (
    <dl className="max-h-[60vh] overflow-y-auto pr-2">
      {shortcuts.map(([action, keys]) => (
        <div key={action} className="flex justify-between border-t border-line py-2 first:border-0">
          <dt>{action}</dt>
          <dd className="font-mono text-label text-muted">{keys}</dd>
        </div>
      ))}
    </dl>
  );
}

function IncomingFile({ name }: { name: string }) {
  return (
    <Titled title="You already have this project">
      <p>
        The file contains <strong>{name}</strong>, which is saved in this browser with different
        content.
      </p>
      <div className="mt-5 flex gap-2">
        <button type="button" className={primary} onClick={() => resolveIncoming('copy')}>
          Keep both
        </button>
        <button type="button" className={secondary} onClick={() => resolveIncoming('replace')}>
          Replace the saved one
        </button>
      </div>
    </Titled>
  );
}

export function Dialogs() {
  const dialog = useUi((s) => s.dialog);
  const setDialog = useUi((s) => s.setDialog);
  const text = useUi((s) => s.text);
  const incoming = useIncoming((s) => s.project);
  const isReview = useAi((s) => s.review !== null) && dialog === 'ai';
  /** What had the focus before, to go back there. */
  const opener = useRef<Element | null>(null);
  // A message from before would cover the buttons of the dialog.
  useEffect(() => {
    if (dialog) toast.dismiss();
  }, [dialog]);
  const close = () => {
    setDialog(null);
    endTyping();
    resolveIncoming(null);
  };
  return (
    <Dialog.Root
      open={dialog !== null || incoming !== null}
      onOpenChange={(open) => !open && close()}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content
          aria-describedby={undefined}
          className={cn(
            'al-dialog floating fixed z-30 overflow-hidden outline-none',
            // Without the zoom of other windows, because the canvas in it measures its steps.
            isReview ? 'inset-3' : 'panel-in inset-x-0 mx-auto',
            !isReview &&
              (dialog === 'ai'
                ? 'top-[5vh] w-[min(1080px,94vw)]'
                : dialog === 'text'
                  ? 'top-[6vh] w-[min(920px,94vw)]'
                  : dialog && ['export', 'import', 'templates'].includes(dialog)
                    ? 'top-[6vh] w-[min(720px,94vw)]'
                    : 'top-[14vh] w-[min(560px,92vw)]'),
          )}
          onOpenAutoFocus={(event) => {
            opener.current = document.activeElement;
            // The editor takes the focus itself once it has loaded.
            if (dialog === 'text') event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            if (!(opener.current instanceof HTMLElement) || !opener.current.isConnected) return;
            event.preventDefault();
            if (document.activeElement === document.body) opener.current.focus();
          }}
        >
          {incoming ? (
            <IncomingFile name={incoming.name} />
          ) : dialog === 'shortcuts' ? (
            <Titled title="Keyboard shortcuts">
              <ShortcutList />
            </Titled>
          ) : dialog === 'projects' ? (
            <Titled title="Projects">
              <ProjectList />
            </Titled>
          ) : dialog === 'settings' ? (
            <Titled title="Project settings">
              <ProjectSettings />
            </Titled>
          ) : dialog === 'export' ? (
            <Titled title="Export">
              <ExportProject />
            </Titled>
          ) : dialog === 'import' ? (
            <Titled title="Import Copilot files">
              <ImportProject />
            </Titled>
          ) : dialog === 'templates' ? (
            <Titled title="Start from a template">
              <Templates />
            </Titled>
          ) : isReview ? (
            <ReviewChanges />
          ) : dialog === 'ai' ? (
            <Titled title="Edit with AI">
              <EditWithAi />
            </Titled>
          ) : dialog === 'text' && text ? (
            <Titled title={text.label}>
              <TextEditor {...text} />
            </Titled>
          ) : dialog === 'rename' ? (
            <Titled title="Rename project">
              <RenameProject />
            </Titled>
          ) : (
            <>
              <Dialog.Title className="sr-only">Command menu</Dialog.Title>
              <CommandMenu />
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
