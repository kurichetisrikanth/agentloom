import { Group, Wrench } from 'lucide-react';
import { Popover } from 'radix-ui';
import type { CSSProperties } from 'react';
import { mainFlow } from '@/core/edit/flow';
import { groupable } from '@/core/edit/groups';
import { cn } from '@/lib/utils';
import { useCanvas } from '@/state/canvas';
import { useOpenFlow, useShown } from '@/state/project';
import { useUi } from '@/state/ui';
import { startDrag } from '../canvas/CanvasNode';
import { addItem, groupSelection } from '../canvas/commands';
import { placeProblem } from '../canvas/drop';
import { ToolSwitches } from '../inspector/Tools';
import { hueOf, itemKinds, items } from '../items';

const button =
  'relative grid w-(--tool) shrink-0 justify-items-center gap-1 rounded-control pt-2.5 pb-1.5 text-caption hover:bg-raised aria-disabled:opacity-45 data-[state=open]:bg-raised disabled:opacity-50 disabled:hover:bg-transparent';

export function Dock() {
  const project = useShown((shown) => shown);
  const compact = useUi((s) => s.design === 'compact');
  const tiles = useUi((s) => s.design === 'bento');
  const inSubflow = useOpenFlow((s) => s.flowId !== null);
  const canGroup = useCanvas((s) => groupable(project, s.nodes).length > 0);
  const only = useCanvas((s) => (s.nodes.length === 1 ? s.nodes[0] : undefined));
  const dragging = useCanvas((s) => s.dragged?.kind === 'tool');
  const step = mainFlow(project).nodes.find((node) => node.id === only);
  const agent =
    step?.type === 'agent' ? project.agents.find((item) => item.id === step.agentId) : undefined;
  return (
    <div
      role="toolbar"
      aria-label="Items"
      aria-orientation={compact ? 'vertical' : 'horizontal'}
      className={
        compact
          ? 'z-10 flex shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line bg-surface p-1'
          : tiles
            ? 'al-tiles z-10 flex shrink-0 gap-2 overflow-x-auto p-0.5'
            : 'floating flex gap-0.5 p-1.5'
      }
    >
      {itemKinds.map((kind, i) => {
        const { icon: Icon, label, about, use } = items[kind];
        const problem = kind === 'subflow' && inSubflow ? placeProblem(kind) : null;
        const ready = !problem;
        return (
          <button
            key={kind}
            type="button"
            className={button}
            style={{ '--hue': hueOf(kind) } as CSSProperties}
            aria-disabled={!ready}
            aria-keyshortcuts={`${i + 1}`}
            title={problem ?? `${about} ${use}`}
            draggable={ready}
            onDragStart={(event) => startDrag(event, { kind }, label)}
            onClick={() => addItem({ kind })}
          >
            <Icon size={20} aria-hidden className="text-(--hue)" />
            <span className="al-tool-label">{label}</span>
            <kbd aria-hidden className="absolute top-1 right-2 font-mono text-[10px] text-muted">
              {i + 1}
            </kbd>
          </button>
        );
      })}
      {!tiles && (
        <span className={cn('shrink-0 bg-line', compact ? 'mx-2 my-1 h-px' : 'mx-1 my-2 w-px')} />
      )}
      <Popover.Root>
        <Popover.Trigger className={button}>
          <Wrench size={20} aria-hidden className="text-muted" />
          <span className="al-tool-label">Tools</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side={compact ? 'right' : 'top'}
            sideOffset={14}
            aria-label="Built-in tools"
            onCloseAutoFocus={(event) => {
              // A dialog that opened in the meantime keeps the focus.
              if (useUi.getState().dialog) event.preventDefault();
            }}
            // Out of the way while a tool is dragged. Removing it would end the drag.
            data-dragging={dragging}
            className="floating panel-in z-20 max-h-[70vh] w-88 origin-bottom overflow-y-auto p-4 data-[dragging=true]:pointer-events-none data-[dragging=true]:opacity-0"
          >
            <h2 className="font-semibold">Built-in tools</h2>
            <p className="mb-3 text-note text-muted">
              {agent
                ? `What ${agent.name} may do. You can also drag a tool onto another agent.`
                : 'Drag a tool onto an agent, or select an agent to switch its tools.'}
            </p>
            <ToolSwitches
              agent={agent}
              onDrag={(event, tool) => startDrag(event, { kind: 'tool', id: tool }, tool)}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <button
        type="button"
        className={button}
        aria-disabled={!canGroup}
        title="Put a frame around the selected steps. It changes nothing in the files."
        onClick={groupSelection}
      >
        <Group size={20} aria-hidden className="text-muted" />
        <span className="al-tool-label">Group</span>
      </button>
    </div>
  );
}
