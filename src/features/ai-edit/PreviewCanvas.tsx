import {
  Background,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  type EdgeTypes,
  getBezierPath,
  Handle,
  type Node,
  type NodeProps,
  type NodeTypes,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewportStore,
} from '@xyflow/react';
import { Minus, PencilLine, Plus } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { type Mark, type Marked, markChanges } from '@/core/ai/marks';
import { instructionIdOf, mainFlow } from '@/core/edit/flow';
import { isBranching } from '@/core/model/graph';
import type { Project } from '@/core/model/project';
import { wayBack } from '@/core/overview/diagram';
import { canvasIds, placesOf } from '@/state/canvas';
import { toEdges } from '../canvas/Canvas';
import type { LineData } from '../canvas/CanvasEdge';
import { Body } from '../canvas/CanvasNode';
import { describeItem } from '../canvas/describe';
import { Wire } from '../canvas/Wire';

const Shown = createContext<Marked | null>(null);

const marks: Record<Mark, { label: string; icon: typeof Plus }> = {
  new: { label: 'New', icon: Plus },
  changed: { label: 'Changed', icon: PencilLine },
  removed: { label: 'Removed', icon: Minus },
};

function PreviewNode({ id }: NodeProps) {
  const shown = useContext(Shown);
  const item = shown && describeItem(shown.project, id);
  if (!item) return null;
  const mark = shown.marks.get(id);
  const node = mainFlow(shown.project).nodes.find((entry) => entry.id === id);
  const isStep = !instructionIdOf(id);
  const { label, icon: Icon } = marks[mark ?? 'new'];
  return (
    <div data-mark={mark}>
      {isStep && <Handle type="target" position={Position.Left} />}
      <Body project={shown.project} id={id} item={item} look="normal" still />
      {node && !isBranching(node) && <Handle type="source" position={Position.Right} />}
      {mark && (
        <span className="al-mark-label">
          <Icon className="al-mark-icon" aria-hidden /> {label}
        </span>
      )}
    </div>
  );
}

function PreviewEdge(p: EdgeProps<Edge<LineData>>) {
  const shown = useContext(Shown);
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
  if (!p.data) return null;
  const { from, to, retry, text } = p.data;
  const look = shown?.lines.has(p.id) ? 'selected' : retry ? 'retry' : 'normal';
  return (
    <>
      <Wire d={path} x1={p.sourceX} x2={p.targetX} from={from} to={to} look={look} />
      {text && (
        <EdgeLabelRenderer>
          <div
            className="al-line"
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
          >
            <span className="al-line-text">{text}</span>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes: NodeTypes = { item: PreviewNode };
const edgeTypes = { line: PreviewEdge } as unknown as EdgeTypes;
const origin: [number, number] = [0, 0.5];
const fitOptions = { padding: { x: 40, y: 60 }, maxZoom: 1, minZoom: 0.2 };
const noData = {};

function Flow({ marked }: { marked: Marked }) {
  const { project } = marked;
  const { fitView } = useReactFlow();
  const level = useViewportStore(({ transform }) =>
    transform[2] < 0.5 ? 'far' : transform[2] < 0.85 ? 'middle' : 'near',
  );
  const [nodes, setNodes] = useState<Node[]>([]);
  useEffect(() => {
    const places = placesOf(project);
    setNodes((old) =>
      canvasIds(project).flatMap((id): Node[] => {
        const position = places[id];
        if (!position) return [];
        const last = old.find((node) => node.id === id);
        return [{ ...(last ?? { id, type: 'item', data: noData }), position }];
      }),
    );
  }, [project]);
  const edges = useMemo(() => toEdges(project, []), [project]);
  const shown = nodes.map(({ id }) => id).join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: another set of steps needs another view
  useEffect(() => {
    // The steps have a size only after they are drawn.
    const timer = setTimeout(() => fitView(fitOptions), 60);
    const again = () => fitView(fitOptions);
    window.addEventListener('resize', again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', again);
    };
  }, [shown, fitView]);
  return (
    <div className="absolute inset-0" data-zoom={level}>
      <ReactFlow
        id="preview"
        nodes={nodes}
        edges={edges as Edge[]}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodeOrigin={origin}
        onNodesChange={(changes) => setNodes((old) => changes.applyTo(old))}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        disableKeyboardA11y
        minZoom={0.2}
        maxZoom={2}
        attributionPosition="bottom-left"
        style={{ '--xy-background-color': 'var(--canvas)' } as React.CSSProperties}
      >
        <Background id="preview" gap={24} size={1.5} color="var(--grid)" />
      </ReactFlow>
    </div>
  );
}

/** The workflow as it would be, with what is new, changed and removed. It can only be looked at. */
export function PreviewCanvas({ before, after }: { before: Project; after: Project }) {
  const marked = useMemo(() => markChanges(before, after), [before, after]);
  const count = (mark: Mark) => [...marked.marks.values()].filter((item) => item === mark).length;
  return (
    <section
      aria-label={`Preview of the canvas: ${count('new')} new, ${count('changed')} changed, ${count('removed')} removed`}
      className="absolute inset-0"
    >
      <Shown.Provider value={marked}>
        <ReactFlowProvider>
          <Flow marked={marked} />
        </ReactFlowProvider>
      </Shown.Provider>
    </section>
  );
}
