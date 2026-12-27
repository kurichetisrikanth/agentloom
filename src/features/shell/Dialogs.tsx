import { Command } from 'cmdk';
import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useUi, type View } from '@/state/ui';
import { hueOf, itemKinds, items } from '../items';
import { IconButton } from './IconButton';
import { mod } from './shortcuts';

const overlay = 'fixed inset-0 z-30 bg-black/35';
const row =
  'flex h-10 cursor-default items-center gap-3 rounded-xl px-3 data-[selected=true]:bg-raised';
const heading =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:text-muted';

function CommandMenu() {
  const ui = useUi();
  const run = (action: () => void) => () => {
    ui.setDialog(null);
    action();
  };
  const view = (name: View) => run(() => ui.setView(name));
  const toggle = (name: 'library' | 'inspector') =>
    run(() => ui.setPanel(name, { open: !ui[name].open }));
  return (
    <Command label="Command menu">
      <Command.Input
        autoFocus
        placeholder="Find an item or a command"
        className="h-13 w-full border-b border-line bg-transparent px-5 text-[15px] outline-none placeholder:text-muted"
      />
      <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto p-2 pt-0">
        <Command.Empty className="p-5 text-muted">Nothing matches. Try another word.</Command.Empty>
        <Command.Group heading="Items" className={heading}>
          {itemKinds.map((kind) => {
            const { icon: Icon, label } = items[kind];
            return (
              <Command.Item key={kind} className={row} onSelect={run(() => ui.pick(kind))}>
                <Icon size={18} aria-hidden style={{ color: hueOf(kind) }} /> {label}
              </Command.Item>
            );
          })}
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
        <Command.Group heading="Theme" className={heading}>
          <Command.Item className={row} onSelect={run(() => ui.setTheme('system'))}>
            Match system theme
          </Command.Item>
          <Command.Item className={row} onSelect={run(() => ui.setTheme('light'))}>
            Light theme
          </Command.Item>
          <Command.Item className={row} onSelect={run(() => ui.setTheme('dark'))}>
            Dark theme
          </Command.Item>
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

const shortcuts = [
  ['Show an item from the dock', '1 to 9'],
  ['Command menu', `${mod} K`],
  ['Focus mode', `${mod} \\`],
  ['Leave focus mode', 'Esc'],
  ['This list', '?'],
];

export function Dialogs() {
  const dialog = useUi((s) => s.dialog);
  const setDialog = useUi((s) => s.setDialog);
  return (
    <Dialog.Root open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content
          aria-describedby={undefined}
          className="floating panel-in fixed inset-x-0 top-[14vh] z-30 mx-auto w-[min(560px,92vw)] overflow-hidden"
        >
          {dialog === 'shortcuts' ? (
            <div className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <Dialog.Title className="text-[17px] font-semibold">
                  Keyboard shortcuts
                </Dialog.Title>
                <Dialog.Close asChild>
                  <IconButton label="Close" icon={X} />
                </Dialog.Close>
              </div>
              <dl>
                {shortcuts.map(([action, keys]) => (
                  <div
                    key={action}
                    className="flex justify-between border-t border-line py-2.5 first:border-0"
                  >
                    <dt>{action}</dt>
                    <dd className="font-mono text-[13px] text-muted">{keys}</dd>
                  </div>
                ))}
              </dl>
            </div>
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
