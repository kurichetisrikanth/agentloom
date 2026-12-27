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
  useRef,
  useState,
} from 'react';
import { cardId, connectProblem, instructionIdOf, mainFlow, retryLines } from '@/core/edit/flow';
import { groupIdOf, groupPlace, shownAs } from '@/core/edit/groups';
import type { LibraryKind } from '@/core/edit/items';
import { exitName, exitsOf } from '@/core/model/graph';
import type { Project } from '@/core/model/project';
import {
  canvasIds,
  type Over,
  openPicker,
  placesOf,
  select,
  setOver,
  useCanvas,
} from '@/state/canvas';
import { compiled } from '@/state/compiled';
import * as store from '@/state/project';
import { useWalkView } from '@/state/walk';
import { hueOf, listFor } from '../items';
import { problemsAt, summaryOf } from '../problems/where';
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
  groupUnder,
  openItem,
  openSelected,
  reveal,
  setView,
  showInWalk,
  walkFit,
  zoomBy,
} from './commands';
import { type Described, describeItem, itemKindOf, spokenName } from './describe';
import { checkDrop } from './drop';
import { fitFrames, frameLayer, moveSteps } from './frames';
import { GroupCanvasNode } from './GroupCanvasNode';

const nodeTypes: NodeTypes = { item: CanvasNode, frame: GroupCanvasNode };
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
  const places = placesOf(project);
  const { problems } = compiled();
  const { groups } = mainFlow(project);
  const before = new Map(old.map((node) => [node.id, node]));
  const nodes = canvasIds(project).flatMap((id): Node[] => {
    const item = describeItem(project, id);
    const place = places[id];
    if (!item || !place) return [];
    const isSelected = selected.includes(id);
    const group = groups.find((entry) => entry.id === groupIdOf(id));
    const isFrame = group && !group.collapsed;
    // A frame and a card have different sizes, so neither starts from the other.
    const old = before.get(id);
    const last = !!old?.zIndex === !!isFrame ? old : undefined;
    // `fitFrames` places a frame around its steps.
    const position = (isFrame && last?.position) || place;
    const found = summaryOf(problemsAt(project, id, problems));
    const ariaLabel = `${spokenName(item)}${found && `, ${found}`}`;
    if (
      last &&
      last.position.x === position.x &&
      last.position.y === position.y &&
      !!last.selected === isSelected &&
      last.ariaLabel === ariaLabel
    ) {
      return [last];
    }
    // React Flow styles the name `group` itself.
    const type = group ? 'frame' : 'item';
    const base = last ?? { id, type, data: noData, ...(isFrame && { zIndex: frameLayer }) };
    return [{ ...base, position, selected: isSelected, ariaLabel }];
  });
  return fitFrames(nodes, mainFlow(project));
}

const endKind = (item: Described | null) => (item && itemKindOf(item.kind)) ?? 'neutral';

/** The lines of the first workflow. */
export function toEdges(project: Project, selected: string[]): Edge<LineData>[] {
  const flow = mainFlow(project);
  const retries = retryLines(flow);
  return flow.edges.flatMap((edge) => {
    if (!edge.to) return [];
    // Lines of a hidden step start and end at the card of its group.
    const source = shownAs(flow, edge.from);
    const target = shownAs(flow, edge.to);
    if (source === target) return [];
    const exits = exitsOf(flow, edge.from);
    const from = describeItem(project, source);
    const to = describeItem(project, target);
    const between = `${from?.title} and ${to?.title}`;
    const isChoice = edge.kind === 'branch';
    const limit = retries.has(edge.id) ? `up to ${edge.maxAttempts}×` : '';
    const isBranch = edge.kind !== 'next';
    const hasRow = isChoice && source === edge.from;
    const text = [hasRow ? '' : exitName(edge), limit].filter(Boolean).join(', ');
    const line: Edge<LineData> = {
      id: edge.id,
      type: 'line',
      source,
      ...(isBranch && source === edge.from && { sourceHandle: edge.id }),
      target,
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
    // The area of an open group is part of the canvas.
    if (element.closest('.al-group')) continue;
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
      ? mainFlow(store.shownProject()).nodes.find((item) => item.id === over.id)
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
    const result = checkDrop(store.shownProject(), dragged, over);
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
  const project = store.useShown((shown) => shown);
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
    () => setNodes((old) => toNodes(store.shownProject(), useCanvas.getState().nodes, old)),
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

  const walk = useWalkView();
  const isWalking = walk !== null;
  useEffect(() => {
    if (!walk) return;
    // A sub-flow that was just opened has to be measured first.
    let tries = 0;
    let frame = requestAnimationFrame(function show() {
      const flow = mainFlow(store.shownProject());
      const step = flow.nodes.find(({ id }) => walk.here.has(id));
      const id = step && shownAs(flow, step.id);
      const element = id && elementOf(id);
      if (element && getComputedStyle(element).visibility !== 'hidden') showInWalk(id);
      else if (++tries < 30) frame = requestAnimationFrame(show);
    });
    return () => cancelAnimationFrame(frame);
  }, [walk]);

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
    const node = mainFlow(store.shownProject()).nodes.find((item) => item.id === from);
    if (!node) return;
    const edgeId = state.fromHandle?.id;
    const groupId = groupUnder(pointOf(event));
    openPicker({
      type: 'step',
      ...(groupId && { groupId }),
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
    finishMove(moved);
  };

  // A group moves its steps by as much as it was moved itself.
  const grabbed = useRef<Node[]>([]);
  const grab = (moved: Node[]) => {
    grabbed.current = moved;
  };
  const finishMove = (moved: Node[]) => {
    const now = store.shownProject();
    const entries = moved.map(({ id, position }) => {
      const groupId = groupIdOf(id);
      const from = grabbed.current.find((node) => node.id === id)?.position ?? position;
      if (!groupId) return [id, position] as const;
      const place = groupPlace(now, groupId);
      return [id, { x: place.x + position.x - from.x, y: place.y + position.y - from.y }] as const;
    });
    store.move(Object.fromEntries(entries));
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: receives drops. The dock buttons, keys and menus do the same.
    <div
      className="absolute inset-0"
      data-zoom={level}
      data-walking={isWalking}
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
          const flow = mainFlow(store.shownProject());
          setNodes((old) => fitFrames(moveSteps(old, changes.applyTo(old), flow), flow));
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
        nodesDraggable={!isWalking}
        nodesConnectable={!isWalking}
        nodesFocusable={!isWalking}
        edgesFocusable={!isWalking}
        elementsSelectable={!isWalking}
        onPaneClick={() => select([])}
        onNodeClick={(event) => {
          if (isWalking) return;
          // A click on an attached item opens that item. The inspector lists them for the keyboard.
          const chip = (event.target as Element).closest<HTMLElement>('[data-item]');
          const { item = '', kind } = chip?.dataset ?? {};
          if (kind) openItem({ list: listFor[kind as LibraryKind], id: item });
        }}
        isValidConnection={({ source, target, sourceHandle }) =>
          !connectProblem(store.shownProject(), source, target, sourceHandle ?? undefined)
        }
        onConnect={({ source, target, sourceHandle }) =>
          connect(source, target, sourceHandle ?? undefined)
        }
        onConnectEnd={onConnectEnd}
        onNodeDoubleClick={(_, { id }) => {
          const kind = describeItem(store.shownProject(), id)?.kind;
          if (isWalking || (kind !== 'subflow' && kind !== 'group')) return;
          select([id]);
          openSelected();
        }}
        onNodeDragStart={(_, __, moved) => grab(moved)}
        onSelectionDragStart={(_, moved) => grab(moved)}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onSelectionDragStop={(_, moved) => finishMove(moved)}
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
        fitViewOptions={isWalking ? walkFit : fitOptions}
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
          const item = describeItem(store.shownProject(), node.id);
          if (item?.kind === 'group') return 'color-mix(in srgb, var(--wire) 35%, transparent)';
          const kind = item && itemKindOf(item.kind);
          return kind ? hueOf(kind) : 'var(--wire)';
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
