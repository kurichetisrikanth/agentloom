import { type Edge, EdgeLabelRenderer, type EdgeProps, getBezierPath } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { memo } from 'react';
import { wayBack } from '@/core/overview/diagram';
import { openPicker, useCanvas } from '@/state/canvas';
import { useWalkView } from '@/state/walk';
import type { ItemKind } from '../items';
import { LineBar } from './ContextBar';
import { Wire } from './Wire';

// The plus button has no tab stop. With the keyboard, select the line and use its bar.
export type LineData = {
  from: ItemKind | 'neutral';
  to: ItemKind | 'neutral';
  retry: boolean;
  /** Starts in the lower half of its step, so a line that leads back goes below. */
  below: boolean;
  text?: string;
  /** "Planner to Reviewer" */
  between: string;
};

export const CanvasEdge = memo(function CanvasEdge(p: EdgeProps<Edge<LineData>>) {
  const over = useCanvas((s) => s.over?.type === 'edge' && s.over.id === p.id);
  const [path, x, y] =
    p.targetX < p.sourceX
      ? wayBack(
          p.sourceX,
          p.sourceY,
          p.targetX,
          p.targetY,
          p.data?.below || p.sourceY > p.targetY + 60,
        )
      : getBezierPath(p);
  const view = useWalkView();
  const walk = view && (view.line === p.id ? 'last' : view.trace.lines.has(p.id) ? 'seen' : 'new');
  if (!p.data) return null;
  const { from, to, retry, text, between } = p.data;
  const active = over || !!p.selected;
  return (
    <>
      <Wire
        d={path}
        x1={p.sourceX}
        x2={p.targetX}
        from={from}
        to={to}
        walk={walk}
        look={active ? 'selected' : retry ? 'retry' : 'normal'}
      />
      <path
        d={path}
        className="react-flow__edge-interaction"
        fill="none"
        strokeOpacity={0}
        strokeWidth={36}
      />
      <EdgeLabelRenderer>
        <div
          className="al-line nodrag nopan"
          data-edge={p.id}
          data-active={active}
          style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
        >
          {text && <span className="al-line-text">{text}</span>}
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Add a step between ${between}`}
            onClick={(event) =>
              openPicker({
                type: 'step',
                edgeId: p.id,
                at: { x: event.clientX - 20, y: event.clientY + 16 },
              })
            }
          >
            <Plus size={14} aria-hidden />
          </button>
        </div>
      </EdgeLabelRenderer>
      {p.selected && <LineBar id={p.id} x={x} y={y} />}
    </>
  );
});
