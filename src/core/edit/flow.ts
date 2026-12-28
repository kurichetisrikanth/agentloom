import {
  branchLimits,
  DEFAULT_ATTEMPTS,
  exitsOf,
  hasOneNext,
  isInLoop,
  pathBetween,
} from '../model/graph.ts';
import type { Flow, FlowEdge, FlowNode, Project } from '../model/project.ts';

export type XY = { x: number; y: number };
/** Creates an ID. Passed in, so this folder stays free of randomness. */
export type NewId = () => string;

/** Space between the right side of one step and the left side of the next. */
export const GAP = 80;
export const widthOf = (type: FlowNode['type'] | 'instruction') =>
  ({ start: 84, end: 74, agent: 240, gate: 140, decision: 220, ask: 220 })[type as string] ?? 200;

/** Instructions are not steps, so their cards need IDs that cannot clash with step IDs. */
export const cardId = (instructionId: string) => `item:${instructionId}`;
export const instructionIdOf = (canvasId: string) =>
  canvasId.startsWith('item:') ? canvasId.slice(5) : null;

export function mainFlow(project: Project): Flow {
  const flow = project.flows[0];
  if (!flow) throw new Error('The project has no workflow');
  return flow;
}

/** The same project with one workflow in front. Edits apply to the first one. */
export function flowFirst(project: Project, flowId: string): Project {
  const flow = project.flows.find((item) => item.id === flowId);
  if (!flow || flow === project.flows[0]) return project;
  return { ...project, flows: [flow, ...project.flows.filter((item) => item !== flow)] };
}

/** Puts the workflows back in the order they had before. New ones come last. */
export function inOrderOf(before: Project, project: Project): Project {
  const place = (flow: Flow) => {
    const i = before.flows.findIndex((item) => item.id === flow.id);
    return i < 0 ? before.flows.length : i;
  };
  return { ...project, flows: project.flows.toSorted((a, b) => place(a) - place(b)) };
}

/** Applies an edit to one workflow of the project. */
export const inFlow = (project: Project, flowId: string, change: (p: Project) => Project) =>
  inOrderOf(project, change(flowFirst(project, flowId)));

/** The ID of Start, which is different in every workflow. */
export const startOf = (project: Project) =>
  mainFlow(project).nodes.find((node) => node.type === 'start')?.id ?? 'start';

export const withFlow = (
  project: Project,
  change: Partial<Pick<Flow, 'nodes' | 'edges' | 'groups'>>,
): Project => ({
  ...project,
  flows: project.flows.map((flow, i) => (i === 0 ? { ...flow, ...change } : flow)),
});

export const withPositions = (project: Project, positions: Record<string, XY>): Project => ({
  ...project,
  view: { ...project.view, positions: { ...project.view.positions, ...positions } },
});

/** Where everything on the canvas is. Items without a saved position get one below the workflow. */
export function positionsOf(project: Project): Record<string, XY> {
  const saved = project.view.positions;
  const { nodes } = mainFlow(project);
  const result: Record<string, XY> = {};
  let x = 0;
  for (const node of nodes) {
    result[node.id] = saved[node.id] ?? { x, y: 0 };
    x = Math.max(x, (result[node.id]?.x ?? 0) + widthOf(node.type) + GAP);
  }
  const below = Math.max(0, ...Object.values(result).map((position) => position.y)) + 240;
  project.instructions
    .filter((instruction) => instruction.scope.type !== 'attached')
    .forEach((instruction, i) => {
      const id = cardId(instruction.id);
      result[id] = saved[id] ?? { x: i * 240, y: below };
    });
  return result;
}

export const nextEdge = (flow: Flow, from: string) =>
  flow.edges.find((edge) => edge.from === from && edge.kind === 'next');

/** Every step after the given one. Lines that go back for another attempt are not followed. */
export function downstream(edges: FlowEdge[], from: string) {
  const found = new Set<string>();
  const queue = [from];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const edge of edges) {
      if (edge.from !== id || edge.maxAttempts || !edge.to || found.has(edge.to)) continue;
      found.add(edge.to);
      queue.push(edge.to);
    }
  }
  return found;
}

type Connected = { problem: string } | { problem: null; edges: FlowEdge[] };

/** The way out of a step that a new line changes: the chosen one, or the first that is free. */
function exitToConnect(flow: Flow, from: FlowNode, exitId: string | undefined, newId: NewId) {
  if (hasOneNext(from)) {
    return nextEdge(flow, from.id) ?? { id: newId(), from: from.id, kind: 'next' as const };
  }
  const exits = exitsOf(flow, from.id);
  return exits.find((edge) => (exitId ? edge.id === exitId : edge.to === undefined));
}

const ENDLESS = 'This would make the workflow go round forever.';

function connected(
  project: Project,
  from: string,
  to: string,
  exitId: string | undefined,
  newId: NewId,
): Connected {
  const flow = mainFlow(project);
  const source = flow.nodes.find((node) => node.id === from);
  const target = flow.nodes.find((node) => node.id === to);
  const no = (problem: string) => ({ problem });
  if (!source || !target) return no('Only steps can be connected.');
  if (from === to) return no('A step cannot lead to itself.');
  if (source.type === 'end') return no('End is the last step.');
  if (target.type === 'start') return no('Nothing can come before Start.');
  const old = exitToConnect(flow, source, exitId, newId);
  if (!old) return no('Choose which branch to change.');
  if (old.to === to) return no('These steps are already connected.');

  const { maxAttempts, ...rest } = old;
  const line: FlowEdge = { ...rest, to };
  let edges = flow.edges.some((edge) => edge.id === line.id)
    ? flow.edges.map((edge) => (edge.id === line.id ? line : edge))
    : [...flow.edges, line];
  // Every loop needs a limit. It goes on the last branch before the line that closes the loop.
  for (;;) {
    const unlimited = edges.filter((edge) => !edge.maxAttempts);
    const back = unlimited.includes(line) && pathBetween(unlimited, to, from);
    if (!back) return { problem: null, edges };
    const choice = [...back, line].findLast(({ kind }) => kind === 'branch' || kind === 'rejected');
    if (!choice) {
      return no(`${ENDLESS} Put a decision, a question or a gate in the loop to end it.`);
    }
    const limit = (choice === line && maxAttempts) || DEFAULT_ATTEMPTS;
    edges = edges.map((edge) => (edge === choice ? { ...edge, maxAttempts: limit } : edge));
  }
}

/**
 * Why two steps cannot be connected, or null when they can. `exitId` is the branch the line starts
 * from. Without it, the first branch that leads nowhere is used.
 */
export const connectProblem = (project: Project, from: string, to: string, exitId?: string) =>
  connected(project, from, to, exitId, () => 'new').problem;

/** Connects two steps. Each way out has one next step, so an older line from it is replaced. */
export function connect(
  project: Project,
  from: string,
  to: string,
  newId: NewId,
  exitId?: string,
): Project {
  const result = connected(project, from, to, exitId, newId);
  return result.problem === null ? withFlow(project, { edges: result.edges }) : project;
}

/** The same way out, leading nowhere. Its name and condition stay. */
export function disconnected({ to: _, maxAttempts: __, ...edge }: FlowEdge): FlowEdge {
  return edge;
}

/** Adds a branch to a decision or a choice to a question. */
export function addBranch(project: Project, nodeId: string, newId: NewId): Project {
  const flow = mainFlow(project);
  const node = flow.nodes.find((item) => item.id === nodeId);
  if (node?.type !== 'decision' && node?.type !== 'ask') return project;
  const exits = exitsOf(flow, nodeId);
  if (exits.length >= branchLimits[node.type][1]) return project;
  const word = node.type === 'ask' ? 'Choice' : 'Branch';
  const taken = exits.map((edge) => edge.label ?? '');
  let n = exits.length + 1;
  while (taken.includes(`${word} ${n}`)) n++;
  const branch: FlowEdge = { id: newId(), from: nodeId, kind: 'branch', label: `${word} ${n}` };
  // "Otherwise" is always read last.
  const last = flow.edges.findIndex((edge) => edge.from === nodeId && edge.otherwise);
  return withFlow(project, {
    edges: last < 0 ? [...flow.edges, branch] : flow.edges.toSpliced(last, 0, branch),
  });
}

/** Removes a branch, but never leaves fewer than a step needs. */
export function removeBranch(project: Project, edgeId: string): Project {
  const flow = mainFlow(project);
  const edge = flow.edges.find((item) => item.id === edgeId);
  if (edge?.kind !== 'branch' || exitsOf(flow, edge.from).length <= 2) return project;
  return withFlow(project, { edges: flow.edges.filter((item) => item !== edge) });
}

export type ExitChange = {
  label?: string;
  condition?: string;
  otherwise?: boolean;
  maxAttempts?: number;
};

/** Changes a way out of a step. Empty texts are left out of the document. */
export function changeExit(project: Project, edgeId: string, change: ExitChange): Project {
  const flow = mainFlow(project);
  const old = flow.edges.find((item) => item.id === edgeId);
  if (!old) return project;
  const line = (text: string) => text.replace(/[\r\n]+/g, ' ');
  const next = { ...old, ...change };
  if (next.label !== undefined) next.label = line(next.label);
  if (next.condition !== undefined) next.condition = line(next.condition);
  if (change.otherwise) delete next.condition;
  if (!next.label) delete next.label;
  if (!next.condition) delete next.condition;
  if (!next.otherwise) delete next.otherwise;
  if (next.maxAttempts !== undefined) {
    next.maxAttempts = Math.min(20, Math.max(1, Math.round(next.maxAttempts) || 1));
  }
  if (!change.otherwise) {
    return withFlow(project, { edges: flow.edges.map((item) => (item === old ? next : item)) });
  }
  // Only one branch can be "otherwise", and it is read last.
  const others = flow.edges
    .filter((item) => item !== old)
    .map(({ otherwise, ...item }) =>
      otherwise && item.from !== old.from ? { ...item, otherwise } : item,
    );
  return withFlow(project, { edges: [...others, next] });
}

/** The lines that have a limit and are part of a loop. The rest are drawn as normal lines. */
export const retryLines = (flow: Flow) =>
  new Set(
    flow.edges
      .filter((edge) => edge.maxAttempts && isInLoop(flow.edges, edge))
      .map((edge) => edge.id),
  );
