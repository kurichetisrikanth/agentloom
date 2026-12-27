import { Group, Wrench } from 'lucide-react';
import { Popover } from 'radix-ui';
import { builtInTools } from '@/core/targets/copilot-harness/tools';
import { startDrag } from '../canvas/CanvasNode';
import { addItem } from '../canvas/commands';
import { canAdd, hueOf, itemKinds, items } from '../items';

const button =
  'relative grid w-[74px] justify-items-center gap-1 rounded-xl pt-2.5 pb-1.5 text-[12px] hover:bg-raised aria-disabled:opacity-45 data-[state=open]:bg-raised disabled:opacity-50 disabled:hover:bg-transparent';

export function Dock() {
  return (
    <div role="toolbar" aria-label="Items" className="floating flex gap-0.5 p-1.5">
      {itemKinds.map((kind, i) => {
        const { icon: Icon, label, about, use } = items[kind];
        const ready = canAdd(kind);
        return (
          <button
            key={kind}
            type="button"
            className={button}
            aria-disabled={!ready}
            aria-keyshortcuts={`${i + 1}`}
            title={ready ? `${about} ${use}` : `${about} This cannot be added yet.`}
            draggable={ready}
            onDragStart={(event) => startDrag(event, { kind }, label)}
            onClick={() => addItem({ kind })}
          >
            <Icon size={20} aria-hidden style={{ color: hueOf(kind) }} />
            {label}
            <kbd aria-hidden className="absolute top-1 right-2 font-mono text-[10px] text-muted">
              {i + 1}
            </kbd>
          </button>
        );
      })}
      <span className="mx-1 my-2 w-px bg-line" />
      <Popover.Root>
        <Popover.Trigger className={button}>
          <Wrench size={20} aria-hidden className="text-muted" />
          Tools
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="top"
            sideOffset={14}
            aria-label="Built-in tools"
            className="floating panel-in z-20 w-72 origin-bottom p-4"
          >
            <h2 className="mb-2 font-semibold">Built-in tools</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              {builtInTools.map((tool) => (
                <div key={tool.name} className="contents">
                  <dt className="font-mono text-[13px]">{tool.name}</dt>
                  <dd className="text-muted">{tool.about}</dd>
                </div>
              ))}
            </dl>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <button type="button" className={button} disabled title="Groups cannot be added yet">
        <Group size={20} aria-hidden className="text-muted" />
        Group
      </button>
    </div>
  );
}
