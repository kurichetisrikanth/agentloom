import {
  Background,
  type Edge,
  type EdgeTypes,
  MiniMap,
  type Node,
  type NodeTypes,
  type OnConnectEnd,
  ReactFlow,
  useViewport,
  useViewportStore,
} from '@xyflow/react';
import { Maximize, Minus, Plus } from 'lucide-react';
import {
  type DragEvent,
  type FocusEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import {
  cardId,
  connectProblem,
  instructionIdOf,
  mainFlow,
  positionsOf,
  retryLines,
} from '@/core/edit/flow';
import type { LibraryKind } from '@/core/edit/items';
import { exitName, exitsOf } from '@/core/model/graph';
import type { Project } from '@/core/model/project';
import { canvasIds, type Over, openPicker, select, setOver, useCanvas } from '@/state/canvas';
import * as store from '@/state/project';
import { hueOf, listFor } from '../items';
import { IconButton } from '../shell/IconButton';
import { CanvasEdge, type LineData } from './CanvasEdge';
import { CanvasNode } from './CanvasNode';
import { ContextBar } from './ContextBar';
import {
  attachCard,
  connect,
  drop,
  elementOf,
  fit,
  fitOptions,
  openItem,
  reveal,
  setView,
  zoomBy,
} from './commands';
import { type Described, describeItem, spokenName } from './describe';
import { checkDrop } from './drop';

const nodeTypes: NodeTypes = { item: CanvasNode };
const edgeTypes = { line: CanvasEdge } as unknown as EdgeTypes;
const noData = {};
const origin: [number, number] = [0, 0.5];
const labels = {
  'node.a11yDescription.default':
    'Press Enter to select. With a selection, arrow keys move between steps and the question mark key lists every shortcut.',
  'node.a11yDescription.keyboardDisabled':
    'Press Enter to select. With a selection, arrow keys move between steps and the question mark key lists every shortcut.',
  'edge.a11yDescription.default':
    'Press Enter to select this line, then a number key to insert a step or Delete to remove it.',
};

/** Canvas nodes for the document. Keeps the old objects where nothing changed, so little redraws. */
function toNodes(project: Project, selected: string[], old: Node[]): Node[] {
  const places = positionsOf(project);
  const before = new Map(old.map((node) => [node.id, node]));
  return canvasIds(project).flatMap((id): Node[] => {
    const item = describeItem(project, id);
    const position = places[id];
    if (!item || !position) return [];
    const last = before.get(id);
    const isSelected = selected.includes(id);
    const ariaLabel = spokenName(item);
    if (
      last &&
      last.position.x === position.x &&
      last.position.y === position.y &&
      !!last.selected === isSelected &&
      last.ariaLabel === ariaLabel
    ) {
      return [last];
    }
    const base = last ?? { id, type: 'item', data: noData };
    return [{ ...base, position, selected: isSelected, ariaLabel }];
  });
}

const endKind = (item: Described | null) =>
  !item || item.kind === 'start' || item.kind === 'end' ? 'neutral' : item.kind;

function toEdges(project: Project, selected: string[]): Edge<LineData>[] {
  const flow = mainFlow(project);
  const retries = retryLines(flow);
  return flow.edges.flatMap((edge) => {
    if (!edge.to) return [];
    const exits = exitsOf(flow, edge.from);
    const from = describeItem(project, edge.from);
    const to = describeItem(project, edge.to);
    const between = `${from?.title} and ${to?.title}`;
    const isChoice = edge.kind === 'branch';
    const limit = retries.has(edge.id) ? `up to ${edge.maxAttempts}×` : '';
    const isBranch = edge.kind !== 'next';
    const text = [isChoice ? '' : exitName(edge), limit].filter(Boolean).join(', ');
    const line: Edge<LineData> = {
      id: edge.id,
      type: 'line',
      source: edge.from,
      ...(isBranch && { sourceHandle: edge.id }),
      target: edge.to,
      selected: selected.includes(edge.id),
      ariaLabel: `Line from ${from?.title} to ${to?.title}${isBranch ? `, ${exitName(edge)}` : ''}`,
      data: {
        from: endKind(from),
        to: endKind(to),
        retry: !!limit,
        below: exits.indexOf(edge) >= exits.length / 2,
        between,
        ...(text && { text }),
      },
    };
    return [line];
  });
}

/** What is under the pointer, ignoring one node that is being dragged. */
function overAt(elements: Element[], except?: string): Over {
  for (const element of elements) {
    const node = element.closest<HTMLElement>('.react-flow__node')?.dataset.id;
    if (node && node !== except) return { type: 'node', id: node };
    const edge =
      element.closest<HTMLElement>('[data-edge]')?.dataset.edge ??
      element.closest<SVGElement>('.react-flow__edge')?.dataset.id;
    if (edge) return { type: 'edge', id: edge };
  }
  return { type: 'canvas' };
}

const pointOf = (event: MouseEvent | TouchEvent) => {
  const point = 'changedTouches' in event ? event.changedTouches[0] : event;
  return { x: point?.clientX ?? 0, y: point?.clientY ?? 0 };
};
const under = (event: MouseEvent | TouchEvent, except?: string) => {
  const { x, y } = pointOf(event);
  return overAt(document.elementsFromPoint(x, y), except);
};
/** The agent below an instruction card that is being dragged. */
function agentUnder(event: MouseEvent | TouchEvent, card: string) {
  const over = under(event, card);
  const node =
    over?.type === 'node'
      ? mainFlow(store.currentProject()).nodes.find((item) => item.id === over.id)
      : undefined;
  return node?.type === 'agent' ? { nodeId: node.id, agentId: node.agentId } : null;
}

function onDrag(event: DragEvent) {
  if (!useCanvas.getState().dragged) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  setOver(overAt([event.target as Element]));
}

/** Says what dropping here would do. */
function DropHint() {
  const text = useCanvas(({ dragged, over }) => {
    if (!dragged || !over) return null;
    const result = checkDrop(store.currentProject(), dragged, over);
    return `${result.ok ? '' : '✕ '}${result.text}`;
  });
  const isCard = useCanvas(
    ({ dragged, nodes }) => !!dragged?.id && nodes.includes(cardId(dragged.id)),
  );
  const over = useCanvas((s) => s.over);
  if (!text || (isCard && over?.type !== 'node')) return null;
  return (
    <div className="floating pointer-events-none absolute top-[72px] left-1/2 z-10 -translate-x-1/2 px-4 py-2 font-medium">
      {text}
    </div>
  );
}

export function Canvas() {
  const project = store.useProject((s) => s.project);
  const selectedNodes = useCanvas((s) => s.nodes);
  const selectedEdges = useCanvas((s) => s.edges);
  const focusRequest = useCanvas((s) => s.focusRequest);
  const level = useViewportStore(({ transform }) =>
    transform[2] < 0.5 ? 'far' : transform[2] < 0.85 ? 'middle' : 'near',
  );
  // A copy for the library to measure and drag. The document changes only when a drag ends.
  const [nodes, setNodes] = useState(() => toNodes(project, selectedNodes, []));
  const edges = useMemo(() => toEdges(project, selectedEdges), [project, selectedEdges]);
  const reset = useCallback(
    () => setNodes((old) => toNodes(store.currentProject(), useCanvas.getState().nodes, old)),
    [],
  );
  useLayoutEffect(() => {
    setNodes((old) => toNodes(project, selectedNodes, old));
  }, [project, selectedNodes]);

  useEffect(() => {
    if (focusRequest === 0) return;
    let tries = 0;
    let frame = 0;
    const focus = () => {
      const id = useCanvas.getState().nodes[0];
      const element = id && elementOf(id);
      // A new node stays hidden until it has been measured.
      if (element && getComputedStyle(element).visibility !== 'hidden') {
        element.focus({ preventScroll: true });
        reveal(id);
      } else if (++tries < 30) frame = requestAnimationFrame(focus);
    };
    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [focusRequest]);

  useEffect(() => {
    const stop = () => useCanvas.setState({ dragged: null, over: null });
    window.addEventListener('dragend', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragend', stop);
      window.removeEventListener('drop', stop);
      setView(null);
    };
  }, []);

  const onConnectEnd: OnConnectEnd = (event, state) => {
    const from = state.fromNode?.id;
    if (state.isValid || !from || !state.to) return;
    const over = under(event);
    if (over?.type === 'node') {
      if (over.id !== from) connect(from, over.id, state.fromHandle?.id ?? undefined);
      return;
    }
    const node = mainFlow(store.currentProject()).nodes.find((item) => item.id === from);
    if (!node) return;
    const edgeId = state.fromHandle?.id;
    openPicker({
      type: 'step',
      ...(edgeId ? { edgeId } : { from }),
      place: state.to,
      at: pointOf(event),
    });
  };

  const onNodeDrag = (event: MouseEvent | TouchEvent, node: Node, moved: Node[]) => {
    const id = instructionIdOf(node.id);
    if (!id || moved.length > 1) return;
    const target = agentUnder(event, node.id);
    if (!useCanvas.getState().dragged) {
      useCanvas.setState({ dragged: { kind: 'instruction', id }, landed: null });
    }
    setOver(target ? { type: 'node', id: target.nodeId } : null);
  };

  const onNodeDragStop = (event: MouseEvent | TouchEvent, node: Node, moved: Node[]) => {
    const id = instructionIdOf(node.id);
    const target = id && moved.length === 1 ? agentUnder(event, node.id) : null;
    useCanvas.setState({ dragged: null, over: null });
    if (id && target) {
      attachCard(id, target.agentId);
      reset();
      return;
    }
    store.move(Object.fromEntries(moved.map((item) => [item.id, item.position])));
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: receives drops. The dock buttons, keys and menus do the same.
    <div
      className="absolute inset-0"
      data-zoom={level}
      onDragEnter={onDrag}
      onDragOver={onDrag}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Element | null)) setOver(null);
      }}
      onDrop={(event) => {
        if (!useCanvas.getState().dragged) return;
        event.preventDefault();
        drop({ x: event.clientX, y: event.clientY });
      }}
      onFocusCapture={(event: FocusEvent) => {
        const element = event.target as HTMLElement;
        if (element.matches('.react-flow__node:focus-visible')) reveal(element.dataset.id ?? '');
      }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges as Edge[]}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodeOrigin={origin}
        onInit={setView}
        onNodesChange={(changes) => {
          setNodes((old) => changes.applyTo(old));
          const picks = changes.getByType('select');
          if (picks.length === 0) return;
          const next = new Set(useCanvas.getState().nodes);
          for (const change of picks) {
            if (change.type !== 'select') continue;
            if (change.selected) next.add(change.id);
            else next.delete(change.id);
          }
          useCanvas.setState({ nodes: [...next], item: null });
        }}
        onEdgesChange={(changes) => {
          const next = new Set(useCanvas.getState().edges);
          for (const change of changes) {
            if (change.type !== 'select') continue;
            if (change.selected) next.add(change.id);
            else next.delete(change.id);
          }
          useCanvas.setState({ edges: [...next] });
        }}
        onPaneClick={() => select([])}
        onNodeClick={(event) => {
          // A click on an attached item opens that item. The inspector lists them for the keyboard.
          const chip = (event.target as Element).closest<HTMLElement>('[data-item]');
          const { item = '', kind } = chip?.dataset ?? {};
          if (kind) openItem({ list: listFor[kind as LibraryKind], id: item });
        }}
        isValidConnection={({ source, target, sourceHandle }) =>
          !connectProblem(store.currentProject(), source, target, sourceHandle ?? undefined)
        }
        onConnect={({ source, target, sourceHandle }) =>
          connect(source, target, sourceHandle ?? undefined)
        }
        onConnectEnd={onConnectEnd}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onSelectionDragStop={(_, moved) =>
          store.move(Object.fromEntries(moved.map((item) => [item.id, item.position])))
        }
        elevateEdgesOnSelect={false}
        connectionRadius={36}
        connectionLineStyle={{ stroke: 'var(--accent)', strokeWidth: 2.5 }}
        connectOnClick={false}
        deleteKeyCode={null}
        multiSelectionKeyCode={['Meta', 'Control']}
        disableKeyboardA11y
        autoPanOnNodeFocus={false}
        ariaLabelConfig={labels}
        nodeDragThreshold={3}
        paneDragThreshold={3}
        fitView
        fitViewOptions={fitOptions}
        minZoom={0.2}
        maxZoom={2}
        attributionPosition="bottom-left"
        aria-label="Workflow canvas"
        tabIndex={-1}
        style={{ '--xy-background-color': 'var(--canvas)' } as React.CSSProperties}
      >
        <Background gap={24} size={1.5} color="var(--grid)" />
        <ContextBar />
      </ReactFlow>
      <DropHint />
    </div>
  );
}

export function MapAndZoom() {
  return (
    <div className="floating w-[184px] overflow-hidden">
      <MiniMap
        pannable
        zoomable
        position="top-left"
        style={{ position: 'static', margin: 0, width: 184, height: 104 }}
        bgColor="var(--surface)"
        maskColor="color-mix(in srgb, var(--canvas) 75%, transparent)"
        maskStrokeColor="var(--wire)"
        maskStrokeWidth={2}
        nodeBorderRadius={20}
        nodeColor={(node) => {
          const item = describeItem(store.currentProject(), node.id);
          return !item || item.kind === 'start' || item.kind === 'end'
            ? 'var(--wire)'
            : hueOf(item.kind);
        }}
        ariaLabel="Map of the workflow"
      />
      <ZoomBar />
    </div>
  );
}

function ZoomBar() {
  const { zoom } = useViewport();
  return (
    <fieldset
      className="flex items-center justify-between border-t border-line p-1"
      aria-label="Zoom"
    >
      <IconButton label="Zoom out" icon={Minus} onClick={() => zoomBy(-1)} />
      <output className="w-11 text-center text-[13px] tabular-nums">
        {Math.round(zoom * 100)}%
      </output>
      <IconButton label="Zoom in" icon={Plus} onClick={() => zoomBy(1)} />
      <IconButton label="Fit to view" icon={Maximize} onClick={fit} />
    </fieldset>
  );
}
