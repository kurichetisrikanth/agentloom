import { useId } from 'react';
import type { ItemKind } from '../items';

type End = ItemKind | 'neutral';
const colour = (end: End) => (end === 'neutral' ? 'var(--wire)' : `var(--${end})`);

/** A line that blends from the colour of one step to the colour of the next. */
export function Wire(p: {
  d: string;
  x1: number;
  x2: number;
  from: End;
  to: End;
  look?: 'normal' | 'selected' | 'retry';
}) {
  const id = useId();
  return (
    <g>
      <defs>
        {/* Page coordinates, because a level line has no height to scale a gradient against. */}
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={p.x1} x2={p.x2} y1="0" y2="0">
          <stop stopColor={colour(p.from)} />
          <stop offset="1" stopColor={colour(p.to)} />
        </linearGradient>
        <marker
          id={`${id}-arrow`}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="11"
          markerHeight="11"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M0 0L8 4L0 8Z" fill={colour(p.to)} />
        </marker>
      </defs>
      <path
        d={p.d}
        fill="none"
        stroke={`url(#${id})`}
        strokeWidth={p.look === 'selected' ? 5 : 2.5}
        strokeDasharray={p.look === 'retry' ? '7 6' : undefined}
        markerEnd={`url(#${id}-arrow)`}
      />
    </g>
  );
}
