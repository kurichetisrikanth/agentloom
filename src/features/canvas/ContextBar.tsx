import { EdgeToolbar, NodeToolbar, Position } from '@xyflow/react';
import { Copy, Link2, Paperclip, Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { instructionIdOf, mainFlow } from '@/core/edit/flow';
import { canRemove } from '@/core/edit/items';
import { openPicker, useCanvas } from '@/state/canvas';
import { useProject } from '@/state/project';
import { deleteSelection, duplicateSelection, openAttach, openConnect } from './commands';

const button = 'flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-[13px] hover:bg-raised';
const bar = 'floating flex gap-0.5 p-1';

const Delete = () => (
  <button type="button" className={button} aria-label="Delete" onClick={deleteSelection}>
    <Trash2 size={15} aria-hidden />
  </button>
);
const Bar = ({ children }: { children: ReactNode }) => (
  <div role="toolbar" aria-label="Selection" className={bar}>
    {children}
  </div>
);

/** The most used actions, beside whatever is selected. */
export function ContextBar() {
  const project = useProject((s) => s.project);
  const nodes = useCanvas((s) => s.nodes);
  const busy = useCanvas((s) => s.dragged !== null || s.picker !== null);
  if (busy) return null;

  const flow = mainFlow(project);
  const only = nodes.length === 1 ? nodes[0] : undefined;
  const step = flow.nodes.find((node) => node.id === only);
  const removable = nodes.some((id) => canRemove(project, id));
  if (nodes.length === 0 || step?.type === 'end') return null;
  const canAttach = step?.type === 'agent' || (only && instructionIdOf(only));
  return (
    <NodeToolbar nodeId={nodes} isVisible position={Position.Top} offset={16}>
      <Bar>
        {canAttach && (
          <button type="button" className={button} onClick={openAttach}>
            <Paperclip size={15} aria-hidden /> {step ? 'Attach' : 'Attach to'}
          </button>
        )}
        {step && (
          <button type="button" className={button} onClick={openConnect}>
            <Link2 size={15} aria-hidden /> Connect
          </button>
        )}
        {removable && (
          <>
            <button type="button" className={button} onClick={duplicateSelection}>
              <Copy size={15} aria-hidden /> Duplicate
            </button>
            <Delete />
          </>
        )}
      </Bar>
    </NodeToolbar>
  );
}

/** The same for a line. `x` and `y` are its middle. */
export function LineBar(p: { id: string; x: number; y: number; canInsert: boolean }) {
  const { id, x, y } = p;
  const alone = useCanvas((s) => s.nodes.length === 0 && s.edges.length === 1 && !s.picker);
  if (!alone) return null;
  return (
    <EdgeToolbar edgeId={id} x={x} y={y} isVisible>
      <div className="-translate-y-10">
        <Bar>
          {p.canInsert && (
            <button
              type="button"
              className={button}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                openPicker({ type: 'step', edgeId: id, at: { x: rect.left, y: rect.bottom + 8 } });
              }}
            >
              <Plus size={15} aria-hidden /> Add step
            </button>
          )}
          <Delete />
        </Bar>
      </div>
    </EdgeToolbar>
  );
}
