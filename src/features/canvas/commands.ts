import type { ReactFlowInstance } from '@xyflow/react';
import { toast } from 'sonner';
import { clipFromText, clipToText, extract } from '@/core/edit/clip';
import type { At } from '@/core/edit/fields';
import { fixLabels } from '@/core/edit/fixes';
import {
  cardId,
  connectProblem,
  instructionIdOf,
  mainFlow,
  startOf,
  type XY,
} from '@/core/edit/flow';
import { groupable, groupCardId, groupIdOf, shownAs } from '@/core/edit/groups';
import {
  attachProblem,
  canRemove,
  itemOf,
  placeInstructionProblem,
  type Source,
} from '@/core/edit/items';
import { DEFAULT_ATTEMPTS } from '@/core/model/graph';
import type { FixName } from '@/core/problems';
import {
  canvasIds,
  type Dragged,
  openPicker,
  placesOf,
  select,
  selectAndFocus,
  useCanvas,
} from '@/state/canvas';
import * as store from '@/state/project';
import { useUi } from '@/state/ui';
import { isWalking } from '@/state/walk';
import { isStepKind, items } from '../items';
import { describeItem } from './describe';
import { checkDrop, placeProblem } from './drop';
import { tidy } from './layout';

let view: ReactFlowInstance | null = null;
/** Set by the canvas while it is shown. */
export const setView = (instance: ReactFlowInstance | null) => {
  view = instance;
};

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const duration = () => (calm() ? 0 : 180);
/** The room around the workflow. Compact has its bar and its tools beside the canvas, not on it. */
export function fitOptions() {
  const compact = useUi.getState().design === 'compact';
  // The walkthrough has its panel on the right, and no dock below.
  const padding = isWalking()
    ? { top: compact ? 40 : 100, bottom: 70, left: 50, right: 430 }
    : { top: compact ? 60 : 90, bottom: compact ? 80 : 160, left: 50, right: 50 };
  return { padding, maxZoom: 1, minZoom: 0.2 };
}
export const fit = () => view?.fitView({ ...fitOptions(), duration: duration() });

export const zoomBy = (direction: 1 | -1) =>
  direction > 0 ? view?.zoomIn({ duration: duration() }) : view?.zoomOut({ duration: duration() });

export const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`);

/** Moves the view only if the node is not fully visible. */
export function reveal(id: string) {
  const rect = elementOf(id)?.getBoundingClientRect();
  const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
  if (!view || !rect || !pane) return;
  const { top, bottom } = fitOptions().padding;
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

/** Keeps the step of the walkthrough beside the panel, and large enough to read. */
export function showInWalk(id: string) {
  const rect = elementOf(id)?.getBoundingClientRect();
  const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
  if (!view || !rect || !pane) return;
  const { top, bottom, left, right } = fitOptions().padding;
  const zoom = Math.max(view.getZoom(), 0.7);
  const visible =
    rect.left >= pane.left + left &&
    rect.right <= pane.right - right &&
    rect.top >= pane.top + top &&
    rect.bottom <= pane.bottom - bottom;
  if (visible && zoom === view.getZoom()) return;
  const middle = view.screenToFlowPosition({
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  });
  const aside = (right - left) / 2 / zoom;
  view.setCenter(middle.x + aside, middle.y, { zoom, duration: duration() });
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
  const node = mainFlow(store.shownProject()).nodes.find((item) => item.id === id);
  return node?.type === 'agent' ? node.agentId : null;
}

function below(project = store.shownProject()): XY {
  const places = placesOf(project);
  const cards = Object.keys(places).filter((id) => instructionIdOf(id));
  const last = places[cards.at(-1) ?? ''];
  if (last) return { x: last.x + 240, y: last.y };
  return { x: 0, y: Math.max(...Object.values(places).map((place) => place.y)) + 200 };
}

export function attachWithNotice(agentId: string, source: Source) {
  const project = store.shownProject();
  const problem = attachProblem(project, agentId, source);
  if (problem) return notify(problem);
  attachAndLand(agentId, source);
  const agent = project.agents.find((item) => item.id === agentId);
  undoable(`${items[source.kind].label} attached to ${agent?.name}`);
}

/** Adds an item from the dock, library or command menu, at the place that fits the selection. */
export function addItem(dragged: Dragged) {
  if (dragged.kind === 'tool') return;
  const project = store.shownProject();
  const { kind, id } = dragged;
  if (dragged.kind === 'instruction') {
    const agentId = selectedAgent();
    if (agentId) return attachWithNotice(agentId, { kind: 'instruction', ...(id && { id }) });
    const problem = placeProblem(kind) ?? placeInstructionProblem(project, id);
    if (problem) return notify(problem);
    return selectAndFocus(store.placeInstruction(id, below(project)));
  }
  if (!isStepKind(kind)) return;
  const refused = placeProblem(kind);
  if (refused) return notify(refused);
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
  const agent = store.shownProject().agents.find((item) => item.id === agentId);
  const itemId =
    source.kind === 'mcp'
      ? agent?.mcp.at(-1)?.serverId
      : (source.kind === 'instruction' ? agent?.instructionIds : agent?.skillIds)?.at(-1);
  if (itemId) useCanvas.setState({ landed: { agentId, itemId } });
}

/** The open group whose area is at a point in the window. */
export function groupUnder({ x, y }: XY) {
  const frame = document
    .elementsFromPoint(x, y)
    .find((element) => element.classList.contains('al-group'));
  const id = frame?.closest<HTMLElement>('.react-flow__node')?.dataset.id;
  return id ? groupIdOf(id) : null;
}

/** Finishes a drag at a point in the window. */
export function drop(point: XY) {
  const { over, dragged } = useCanvas.getState();
  useCanvas.setState({ dragged: null, over: null });
  if (!over || !dragged || !view) return;
  const result = checkDrop(store.shownProject(), dragged, over);
  if (!result.ok) return notify(result.text);
  const { x, y } = view.screenToFlowPosition(point);
  const at = { x: x - 100, y };
  if (result.action === 'attach') {
    attachAndLand(result.agentId, result.source);
    if (over.type === 'node') select([over.id]);
  } else if (result.action === 'tool') {
    store.setTool(result.agentId, result.tool, true);
    if (over.type === 'node') select([over.id]);
    const agent = store.shownProject().agents.find((item) => item.id === result.agentId);
    undoable(`${agent?.name} can use ${result.tool}`);
  } else if (result.action === 'place') {
    selectAndFocus(store.placeInstruction(result.id, at));
  } else {
    const groupId = groupUnder(point);
    const place = {
      at,
      ...(result.edgeId && { edgeId: result.edgeId }),
      ...(groupId && { groupId }),
    };
    selectAndFocus(store.addStep(result.source, place));
  }
}

/** Shows a library item in the inspector. The selection on the canvas stays. */
export function openItem(at: At) {
  useCanvas.setState({ item: at });
  useUi.getState().setPanel('inspector', { open: true });
}

/** Opens a sub-flow in place of the workflow, and goes to its Start. */
export function openSubflow(flowId: string) {
  useCanvas.setState({ picker: null });
  store.showFlow(flowId);
  selectAndFocus(startOf(store.shownProject()));
}

/** Goes back to the main workflow, to the step that uses the sub-flow. */
export function leaveSubflow() {
  const { flowId } = store.useOpenFlow.getState();
  if (!flowId) return;
  useCanvas.setState({ picker: null });
  store.showFlow(null);
  const project = store.shownProject();
  const flow = mainFlow(project);
  const use = flow.nodes.find((node) => node.type === 'subflow' && node.flowId === flowId);
  if (use) selectAndFocus(shownAs(flow, use.id));
  else select([]);
}

/** Opens the selected sub-flow, or opens or collapses the selected group. */
export function openSelected() {
  const flow = mainFlow(store.shownProject());
  const id = selected() ?? '';
  const node = flow.nodes.find((item) => item.id === id);
  if (node?.type === 'subflow') return openSubflow(node.flowId);
  const group = flow.groups.find((item) => groupCardId(item.id) === id);
  if (!group) return notify('Select a sub-flow or a group first.');
  store.changeGroup(group.id, { collapsed: !group.collapsed });
  selectAndFocus(id);
}

/** Puts the selected steps in one group. */
export function groupSelection() {
  const { nodes } = useCanvas.getState();
  if (groupable(store.shownProject(), nodes).length === 0) {
    return notify('Select the steps to group first.');
  }
  selectAndFocus(store.group(nodes));
}

export function ungroupSelection() {
  const { nodes } = useCanvas.getState();
  const ids = nodes.flatMap((id) => groupIdOf(id) ?? []);
  if (ids.length === 0) return notify('Select a group first.');
  store.ungroup(ids);
  undoable('Ungrouped. The steps stay.');
}

/** Finds an item on the canvas, or else in the inspector, and gives its place to `pick`. */
function find(itemId: string, pick: (canvasId: string) => void) {
  const { flows } = store.currentProject();
  const uses = (node: (typeof flows)[number]['nodes'][number]) =>
    node.id === itemId || (node.type === 'agent' && node.agentId === itemId);
  const flow =
    flows.find((item) => item.id === itemId) ?? flows.find((item) => item.nodes.some(uses));
  if (flow) {
    store.showFlow(flow === flows[0] ? null : flow.id);
    const node = flow.nodes.find(uses);
    // A step in a collapsed group has to be visible to be selected.
    if (mainFlow(store.shownProject()).groups.find((g) => g.id === node?.groupId)?.collapsed) {
      store.changeGroup(node?.groupId ?? '', { collapsed: false });
    }
    return pick(node?.id ?? startOf(store.shownProject()));
  }
  const project = store.currentProject();
  if (project.instructions.some((item) => item.id === itemId && item.scope.type !== 'attached')) {
    store.showFlow(null);
    return pick(cardId(itemId));
  }
  for (const list of ['agents', 'instructions', 'skills', 'mcpServers'] as const) {
    if (project[list].some((item) => item.id === itemId)) return openItem({ list, id: itemId });
  }
}

/** Shows the item a problem is about: on the canvas if it is there, or else in the inspector. */
export function goTo(itemId: string) {
  useUi.getState().setView('design');
  useUi.getState().setPanel('inspector', { open: true });
  find(itemId, selectAndFocus);
}

/** Selects what a line of a file comes from. The keyboard focus stays in the file. */
export function showSource(at: At, owner?: At) {
  const pick = (id: string) => {
    select([id]);
    // After the canvas has opened the right workflow.
    setTimeout(() => reveal(id), 60);
  };
  const project = store.currentProject();
  const isAttached =
    owner?.list === 'agents' && at.list !== 'steps' && at.list !== 'agents' && at.list !== 'flows';
  if (isAttached) {
    find(owner.id, pick);
    return openItem(at);
  }
  // A skill or tool that a step uses is selected through that step.
  const step = project.flows
    .flatMap((flow) => flow.nodes)
    .find((node) => at.list !== 'steps' && itemOf(node) === at.id);
  find(at.list === 'flows' ? at.id : (step?.id ?? at.id), pick);
}

/** Solves a problem in one step, which can be undone. */
export function fixProblem(name: FixName, itemId: string) {
  const before = store.currentProject();
  store.fix(name, itemId);
  if (store.currentProject() === before) return notify('This cannot be fixed automatically.');
  undoable(`Done: ${fixLabels[name].toLowerCase()}`);
}

export function connect(from: string, to: string, exitId?: string) {
  const before = store.shownProject();
  const problem = connectProblem(before, from, to, exitId);
  if (problem) return notify(problem);
  store.connect(from, to, exitId);
  const limits = (project: typeof before) =>
    mainFlow(project).edges.filter((edge) => edge.maxAttempts).length;
  if (limits(store.shownProject()) > limits(before)) {
    undoable(`This goes back, so it is limited to ${DEFAULT_ATTEMPTS} attempts`);
  }
}

export function deleteSelection() {
  const { nodes, edges } = useCanvas.getState();
  const project = store.shownProject();
  if (nodes.length + edges.length === 0) return;
  const removable = nodes.filter((id) => canRemove(project, id));
  if (removable.length + edges.length === 0) return notify('Start and End always stay.');
  const name = selected() && describeItem(project, selected() ?? '')?.title;
  store.remove(removable, edges);
  document.querySelector<HTMLElement>('.react-flow')?.focus({ preventScroll: true });
  const groups = removable.filter(groupIdOf).length;
  if (groups === removable.length && groups > 0) return undoable('Ungrouped. The steps stay.');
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
  const hasSubflow = mainFlow(clip).nodes.some((node) => node.type === 'subflow');
  const problem = hasSubflow && placeProblem('subflow');
  if (problem) return notify(problem);
  select(store.paste(clip, { x: 0, y: distance }));
}
export const duplicateSelection = () =>
  add(extract(store.shownProject(), useCanvas.getState().nodes), 180);

let pastes = 0;
/** The selection as text for the clipboard, or null if there is nothing to copy. */
export function copySelection() {
  const clip = extract(store.shownProject(), useCanvas.getState().nodes);
  pastes = 0;
  return clip && clipToText(clip);
}
/** Returns false if the text is not something this app copied. */
export function pasteText(text: string) {
  const clip = clipFromText(text);
  if (clip) add(clip, 180 * ++pastes);
  return clip !== null;
}

export const selectAll = () => select(canvasIds(store.shownProject()));

export async function tidyLayout() {
  const project = store.shownProject();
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
  if (store.shownProject() !== project) return notify('The workflow changed. Try again.');
  store.move(positions);
  setTimeout(fit, 50);
}

/** Moves the selection a small distance. */
export function nudge(dx: number, dy: number) {
  const places = placesOf(store.shownProject());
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
  const project = store.shownProject();
  const from = useCanvas.getState().nodes.at(-1);
  if (!from) return selectAndFocus(startOf(project));
  const places = placesOf(project);
  const here = places[from];
  if (!here) return;
  const flow = mainFlow(project);
  // A collapsed group stands for its steps.
  const lines = flow.edges.flatMap((edge) =>
    edge.to ? [[shownAs(flow, edge.from), shownAs(flow, edge.to)] as const] : [],
  );
  const linked = lines
    .flatMap(([a, b]) =>
      direction === 'right' && a === from ? [b] : direction === 'left' && b === from ? [a] : [],
    )
    .filter((id) => id !== from);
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
  const project = store.shownProject();
  const node = mainFlow(project).nodes.find((item) => item.id === id);
  if (!node) return notify('Select a step first.');
  openPicker({ type: 'connect', from: node.id, at: under(node.id) });
}

/** Attaches an instruction card to an agent. Used by the menu and by dragging the card. */
export function attachCard(instructionId: string, agentId: string) {
  attachWithNotice(agentId, { kind: 'instruction', id: instructionId });
  if (!canvasIds(store.shownProject()).includes(cardId(instructionId))) select([]);
}
