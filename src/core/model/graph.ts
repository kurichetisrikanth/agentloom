import type { Flow, FlowEdge, FlowNode } from './project.ts';

/** How many branches each type of step may have. Every other step has one next step. */
export const branchLimits = { decision: [2, 10], ask: [2, 4] } as const;

export const DEFAULT_ATTEMPTS = 3;

export type Branching = Extract<FlowNode, { type: 'decision' | 'ask' | 'gate' }>;
export const isBranching = (node: FlowNode): node is Branching =>
  node.type === 'decision' || node.type === 'ask' || node.type === 'gate';

/** Steps that continue to exactly one other step. */
export const hasOneNext = (node: FlowNode) => node.type !== 'end' && !isBranching(node);

/** The ways out of a step in the order they are shown. A gate shows its approval first. */
export const exitsOf = (flow: Pick<Flow, 'edges'>, id: string): FlowEdge[] =>
  flow.edges
    .filter((edge) => edge.from === id)
    .sort((a, b) => Number(a.kind === 'rejected') - Number(b.kind === 'rejected'));

/** What a way out is called on the canvas and in messages. */
export function exitName(edge: FlowEdge) {
  if (edge.kind === 'approved') return 'Approved';
  if (edge.kind === 'rejected') return 'Rejected';
  return edge.label || (edge.otherwise ? 'Otherwise' : '');
}

function byStart(edges: FlowEdge[]) {
  const leaving = new Map<string, FlowEdge[]>();
  for (const edge of edges) {
    const list = leaving.get(edge.from);
    if (list) list.push(edge);
    else leaving.set(edge.from, [edge]);
  }
  return leaving;
}

/** The lines of the shortest way between two steps, or null if there is none. */
export function pathBetween(edges: FlowEdge[], from: string, to: string): FlowEdge[] | null {
  const leaving = byStart(edges);
  const cameBy = new Map<string, FlowEdge>();
  const queue = [from];
  for (const id of queue) {
    for (const edge of leaving.get(id) ?? []) {
      if (edge.to === undefined || cameBy.has(edge.to)) continue;
      cameBy.set(edge.to, edge);
      if (edge.to !== to) {
        queue.push(edge.to);
        continue;
      }
      const path = [edge];
      while (path[0] && path[0].from !== from) {
        const previous = cameBy.get(path[0].from);
        if (!previous) return null;
        path.unshift(previous);
      }
      return path;
    }
  }
  return null;
}

/** Every step that can come after the given one. It includes itself only if there is a loop. */
export function reach(edges: FlowEdge[], from: string): Set<string> {
  const leaving = byStart(edges);
  const found = new Set<string>();
  const queue = [from];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const { to } of leaving.get(id) ?? []) {
      if (to === undefined || found.has(to)) continue;
      found.add(to);
      queue.push(to);
    }
  }
  return found;
}

/** Whether a line is part of a loop, so its attempt limit means something. */
export const isInLoop = (edges: FlowEdge[], edge: FlowEdge) =>
  edge.to !== undefined && (edge.to === edge.from || reach(edges, edge.to).has(edge.from));

/** Lines that go round without any limit. Empty when every loop has one. */
export function endlessLines(edges: FlowEdge[]): FlowEdge[] {
  const unlimited = edges.filter((edge) => !edge.maxAttempts);
  return unlimited.filter((edge) => isInLoop(unlimited, edge));
}

/**
 * The steps that can be reached from Start, each one before the steps it leads to. A line to a step
 * that comes earlier in this list goes back.
 */
export function runningOrder(flow: Flow): FlowNode[] {
  const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const order: FlowNode[] = [];
  const visit = (node: FlowNode) => {
    seen.add(node.id);
    // Backwards, because the list is turned around at the end.
    for (const { to = '' } of exitsOf(flow, node.id).reverse()) {
      const next = nodes.get(to);
      if (next && !seen.has(to)) visit(next);
    }
    order.push(node);
  };
  const start = flow.nodes.find((node) => node.type === 'start');
  if (start) visit(start);
  return order.reverse();
}
