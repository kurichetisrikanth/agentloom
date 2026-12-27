import { Background, ReactFlow, useReactFlow, useViewport } from '@xyflow/react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { IconButton } from '../shell/IconButton';

export function Canvas() {
  return (
    <ReactFlow
      nodes={[]}
      edges={[]}
      minZoom={0.2}
      maxZoom={2}
      aria-label="Workflow canvas"
      style={{ '--xy-background-color': 'var(--canvas)' } as React.CSSProperties}
    >
      <Background gap={24} size={1.5} color="var(--grid)" />
    </ReactFlow>
  );
}

export function ZoomBar() {
  const { zoomIn, zoomOut, setViewport } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <fieldset className="floating flex items-center p-1" aria-label="Zoom">
      <IconButton label="Zoom out" icon={Minus} onClick={() => zoomOut()} />
      <output className="w-11 text-center text-[13px] tabular-nums">
        {Math.round(zoom * 100)}%
      </output>
      <IconButton label="Zoom in" icon={Plus} onClick={() => zoomIn()} />
      <IconButton
        label="Reset view"
        icon={Maximize}
        onClick={() => setViewport({ x: 0, y: 0, zoom: 1 })}
      />
    </fieldset>
  );
}
