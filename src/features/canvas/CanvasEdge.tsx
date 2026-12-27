import { type Edge, EdgeLabelRenderer, type EdgeProps, getBezierPath } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { memo } from 'react';
import { openPicker, useCanvas } from '@/state/canvas';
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

/** Goes around the steps in between, so a line that leads back is never hidden behind them. */
export function pathBack(
  {
    sourceX: x1,
    sourceY: y1,
    targetX: x2,
    targetY: y2,
  }: Pick<EdgeProps, 'sourceX' | 'sourceY' | 'targetX' | 'targetY'>,
  below: boolean,
) {
  const top = below ? Math.max(y1, y2) + 170 : Math.min(y1, y2) - 170;
  const r = 60;
  const path = [
    `M${x1} ${y1}`,
    `C${x1 + r} ${y1} ${x1 + r} ${top} ${x1 - 20} ${top}`,
    `L${x2 + 20} ${top}`,
    `C${x2 - r} ${top} ${x2 - r} ${y2} ${x2} ${y2}`,
  ].join('');
  return [path, (x1 + x2) / 2, top] as const;
}

export const CanvasEdge = memo(function CanvasEdge(p: EdgeProps<Edge<LineData>>) {
  const over = useCanvas((s) => s.over?.type === 'edge' && s.over.id === p.id);
  const [path, x, y] =
    p.targetX < p.sourceX
      ? pathBack(p, p.data?.below || p.sourceY > p.targetY + 60)
      : getBezierPath(p);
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
