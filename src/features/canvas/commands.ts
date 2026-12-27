import type { ReactFlowInstance } from '@xyflow/react';
import { toast } from 'sonner';
import { clipFromText, clipToText, extract } from '@/core/edit/clip';
import type { At } from '@/core/edit/fields';
import {
  cardId,
  connectProblem,
  instructionIdOf,
  mainFlow,
  positionsOf,
  type XY,
} from '@/core/edit/flow';
import { attachProblem, canRemove, placeInstructionProblem, type Source } from '@/core/edit/items';
import { DEFAULT_ATTEMPTS } from '@/core/model/graph';
import {
  canvasIds,
  type Dragged,
  openPicker,
  select,
  selectAndFocus,
  useCanvas,
} from '@/state/canvas';
import * as store from '@/state/project';
import { useUi } from '@/state/ui';
import { canAdd, isStepKind, items } from '../items';
import { describeItem } from './describe';
import { checkDrop } from './drop';
import { tidy } from './layout';

let view: ReactFlowInstance | null = null;
/** Set by the canvas while it is shown. */
export const setView = (instance: ReactFlowInstance | null) => {
  view = instance;
};

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const duration = () => (calm() ? 0 : 180);
export const fitOptions = {
  padding: { top: 90, bottom: 160, left: 50, right: 50 },
  maxZoom: 1,
  minZoom: 0.2,
};
export const fit = () => view?.fitView({ ...fitOptions, duration: duration() });

export const zoomBy = (direction: 1 | -1) =>
  direction > 0 ? view?.zoomIn({ duration: duration() }) : view?.zoomOut({ duration: duration() });

export const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`);

/** Moves the view only if the node is not fully visible. */
export function reveal(id: string) {
  const rect = elementOf(id)?.getBoundingClientRect();
  const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
  if (!view || !rect || !pane) return;
  const { top, bottom } = fitOptions.padding;
  const visible =
    rect.left >= pane.left + 8 &&
    rect.right <= pane.right - 8 &&
    rect.top >= pane.top + top - 30 &&
    rect.bottom <= pane.bottom - bottom + 40;
  if (visible) return;
  const middle = view.screenToFlowPosition({
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  });
  view.setCenter(middle.x, middle.y, { zoom: view.getZoom(), duration: duration() });
}

export const notify = (text: string) => toast(text);

/** Says what was done and offers to undo it, until something else changes. */
export function undoable(text: string) {
  const project = store.currentProject();
  const onClick = () => {
    // Never undo something newer than what the message is about.
    if (store.currentProject() === project) store.undo();
  };
  // Its own ID, so closing this message late can never close the next one.
  const id = toast(text, { action: { label: 'Undo', onClick } });
  const stop = store.useProject.subscribe((state) => {
    if (state.project === project) return;
    stop();
    // A message that has not been drawn yet cannot be dismissed.
    setTimeout(() => toast.dismiss(id), 60);
  });
}

/** The only selected step or card. */
function selected() {
  const { nodes } = useCanvas.getState();
  return nodes.length === 1 ? (nodes[0] ?? null) : null;
}
function selectedAgent() {
  const id = selected();
  const node = mainFlow(store.currentProject()).nodes.find((item) => item.id === id);
  return node?.type === 'agent' ? node.agentId : null;
}

function below(project = store.currentProject()): XY {
  const places = positionsOf(project);
  const cards = Object.keys(places).filter((id) => instructionIdOf(id));
  const last = places[cards.at(-1) ?? ''];
  if (last) return { x: last.x + 240, y: last.y };
  return { x: 0, y: Math.max(...Object.values(places).map((place) => place.y)) + 200 };
}

export function attachWithNotice(agentId: string, source: Source) {
  const project = store.currentProject();
  const problem = attachProblem(project, agentId, source);
  if (problem) return notify(problem);
  attachAndLand(agentId, source);
  const agent = project.agents.find((item) => item.id === agentId);
  undoable(`${items[source.kind].label} attached to ${agent?.name}`);
}

/** Adds an item from the dock, library or command menu, at the place that fits the selection. */
export function addItem(dragged: Dragged) {
  if (dragged.kind === 'tool') return;
  if (!canAdd(dragged.kind)) return notify(`${items[dragged.kind].label} cannot be added yet.`);
  const project = store.currentProject();
  const { kind, id } = dragged;
  if (dragged.kind === 'instruction') {
    const agentId = selectedAgent();
    if (agentId) return attachWithNotice(agentId, { kind: 'instruction', ...(id && { id }) });
    const problem = placeInstructionProblem(project, id);
    if (problem) return notify(problem);
    return selectAndFocus(store.placeInstruction(id, below(project)));
  }
  if (!isStepKind(kind)) return;
  const flow = mainFlow(project);
  const { edges } = useCanvas.getState();
  const node = flow.nodes.find((item) => item.id === selected());
  const intoEnd = flow.edges.find(
    (edge) => flow.nodes.find((item) => item.id === edge.to)?.type === 'end',
  );
  if (edges.length === 1) {
    const result = checkDrop(project, dragged, { type: 'edge', id: edges[0] ?? '' });
    if (!result.ok) return notify(result.text);
  }
  const place =
    edges.length === 1
      ? { edgeId: edges[0] ?? '' }
      : node && node.type !== 'end'
        ? { after: node.id }
        : intoEnd
          ? { edgeId: intoEnd.id }
          : { at: below(project) };
  selectAndFocus(store.addStep({ kind, ...(id && { id }) }, place));
}

/** Attaches and remembers what was attached, so the node can show it landing. */
function attachAndLand(agentId: string, source: Source) {
  store.attach(agentId, source);
  const agent = store.currentProject().agents.find((item) => item.id === agentId);
  const itemId =
    source.kind === 'mcp'
      ? agent?.mcp.at(-1)?.serverId
      : (source.kind === 'instruction' ? agent?.instructionIds : agent?.skillIds)?.at(-1);
  if (itemId) useCanvas.setState({ landed: { agentId, itemId } });
}

/** Finishes a drag at a point in the window. */
export function drop(point: XY) {
  const { over, dragged } = useCanvas.getState();
  useCanvas.setState({ dragged: null, over: null });
  if (!over || !dragged || !view) return;
  const result = checkDrop(store.currentProject(), dragged, over);
  if (!result.ok) return notify(result.text);
  const { x, y } = view.screenToFlowPosition(point);
  const at = { x: x - 100, y };
  if (result.action === 'attach') {
    attachAndLand(result.agentId, result.source);
    if (over.type === 'node') select([over.id]);
  } else if (result.action === 'tool') {
    store.setTool(result.agentId, result.tool, true);
    if (over.type === 'node') select([over.id]);
    const agent = store.currentProject().agents.find((item) => item.id === result.agentId);
    undoable(`${agent?.name} can use ${result.tool}`);
  } else if (result.action === 'place') {
    selectAndFocus(store.placeInstruction(result.id, at));
  } else {
    const place = result.edgeId ? { at, edgeId: result.edgeId } : { at };
    selectAndFocus(store.addStep(result.source, place));
  }
}

/** Shows a library item in the inspector. The selection on the canvas stays. */
export function openItem(at: At) {
  useCanvas.setState({ item: at });
  useUi.getState().setPanel('inspector', { open: true });
}

/** Shows the item a problem is about: on the canvas if it is there, or else in the inspector. */
export function goTo(itemId: string) {
  const project = store.currentProject();
  useUi.getState().setView('design');
  useUi.getState().setPanel('inspector', { open: true });
  const { nodes, id: flowId } = mainFlow(project);
  const node = nodes.find(
    (item) => item.id === itemId || (item.type === 'agent' && item.agentId === itemId),
  );
  if (node) return selectAndFocus(node.id);
  if (itemId === flowId) return selectAndFocus('start');
  if (canvasIds(project).includes(cardId(itemId))) return selectAndFocus(cardId(itemId));
  for (const list of ['agents', 'instructions', 'skills', 'mcpServers'] as const) {
    if (project[list].some((item) => item.id === itemId)) return openItem({ list, id: itemId });
  }
}

export function connect(from: string, to: string, exitId?: string) {
  const before = store.currentProject();
  const problem = connectProblem(before, from, to, exitId);
  if (problem) return notify(problem);
  store.connect(from, to, exitId);
  const limits = (project: typeof before) =>
    mainFlow(project).edges.filter((edge) => edge.maxAttempts).length;
  if (limits(store.currentProject()) > limits(before)) {
    undoable(`This goes back, so it is limited to ${DEFAULT_ATTEMPTS} attempts`);
  }
}

export function deleteSelection() {
  const { nodes, edges } = useCanvas.getState();
  const project = store.currentProject();
  if (nodes.length + edges.length === 0) return;
  const removable = nodes.filter((id) => canRemove(project, id));
  if (removable.length + edges.length === 0) return notify('Start and End always stay.');
  const name = selected() && describeItem(project, selected() ?? '')?.title;
  store.remove(removable, edges);
  document.querySelector<HTMLElement>('.react-flow')?.focus({ preventScroll: true });
  undoable(
    name
      ? `${name} removed`
      : removable.length > 0
        ? `${removable.length} items removed`
        : 'Line removed',
  );
}

function add(clip: ReturnType<typeof extract>, distance: number) {
  if (!clip) return notify('Select a step or card to copy first.');
  select(store.paste(clip, { x: 0, y: distance }));
}
export const duplicateSelection = () =>
  add(extract(store.currentProject(), useCanvas.getState().nodes), 180);

let pastes = 0;
/** The selection as text for the clipboard, or null if there is nothing to copy. */
export function copySelection() {
  const clip = extract(store.currentProject(), useCanvas.getState().nodes);
  pastes = 0;
  return clip && clipToText(clip);
}
/** Returns false if the text is not something this app copied. */
export function pasteText(text: string) {
  const clip = clipFromText(text);
  if (clip) add(clip, 180 * ++pastes);
  return clip !== null;
}

export const selectAll = () => select(canvasIds(store.currentProject()));

export async function tidyLayout() {
  const project = store.currentProject();
  const sizes = new Map(
    (view?.getNodes() ?? []).map(({ id, measured }) => {
      const handles = view?.getInternalNode(id)?.internals.handleBounds?.source ?? [];
      return [
        id,
        {
          width: measured?.width ?? 240,
          height: measured?.height ?? 100,
          exits: Object.fromEntries(
            handles.flatMap((h) => (h.id ? [[h.id, h.y + h.height / 2]] : [])),
          ),
        },
      ];
    }),
  );
  const positions = await tidy(project, sizes);
  if (store.currentProject() !== project) return notify('The workflow changed. Try again.');
  store.move(positions);
  setTimeout(fit, 50);
}

/** Moves the selection a small distance. */
export function nudge(dx: number, dy: number) {
  const places = positionsOf(store.currentProject());
  const moved: Record<string, XY> = {};
  for (const id of useCanvas.getState().nodes) {
    const place = places[id];
    if (place) moved[id] = { x: place.x + dx, y: place.y + dy };
  }
  if (Object.keys(moved).length > 0) store.move(moved);
}

export type Direction = 'left' | 'right' | 'up' | 'down';

/** Selects the connected step in that direction, or else the nearest item there. */
export function step(direction: Direction) {
  const project = store.currentProject();
  const from = useCanvas.getState().nodes.at(-1);
  if (!from) return selectAndFocus('start');
  const places = positionsOf(project);
  const here = places[from];
  if (!here) return;
  const { edges } = mainFlow(project);
  const linked =
    direction === 'right'
      ? edges.flatMap((edge) => (edge.from === from && edge.to ? [edge.to] : []))
      : direction === 'left'
        ? edges.filter((edge) => edge.to === from).map((edge) => edge.from)
        : [];
  const sideways = direction === 'left' || direction === 'right';
  const sign = direction === 'right' || direction === 'down' ? 1 : -1;
  const distance = (id: string) => {
    const there = places[id] ?? here;
    const x = there.x - here.x;
    const y = there.y - here.y;
    const [along, across] = sideways ? [x * sign, y] : [y * sign, x];
    return linked.includes(id) || along > 0 ? Math.abs(along) + 2 * Math.abs(across) : null;
  };
  const best = (linked.length > 0 ? linked : Object.keys(places))
    .flatMap((id) => {
      const d = id === from ? null : distance(id);
      return d === null ? [] : [{ id, d }];
    })
    .sort((a, b) => a.d - b.d)[0];
  if (best) selectAndFocus(best.id);
}

function under(id: string): XY {
  const rect = elementOf(id)?.getBoundingClientRect();
  return rect ? { x: rect.left, y: rect.bottom + 10 } : { x: 400, y: 200 };
}

export function openAttach() {
  const id = selected();
  const instructionId = id && instructionIdOf(id);
  const agentId = selectedAgent();
  if (id && instructionId) openPicker({ type: 'agent', instructionId, at: under(id) });
  else if (id && agentId) openPicker({ type: 'attach', agentId, at: under(id) });
  else notify('Select an agent first.');
}

export function openConnect() {
  const id = selected();
  const project = store.currentProject();
  const node = mainFlow(project).nodes.find((item) => item.id === id);
  if (!node) return notify('Select a step first.');
  openPicker({ type: 'connect', from: node.id, at: under(node.id) });
}

/** Attaches an instruction card to an agent. Used by the menu and by dragging the card. */
export function attachCard(instructionId: string, agentId: string) {
  attachWithNotice(agentId, { kind: 'instruction', id: instructionId });
  if (!canvasIds(store.currentProject()).includes(cardId(instructionId))) select([]);
}
