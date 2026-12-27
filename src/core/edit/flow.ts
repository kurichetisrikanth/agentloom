import type { Flow, FlowEdge, FlowNode, Project } from '../model/project.ts';

export type XY = { x: number; y: number };
/** Creates an ID. Passed in, so this folder stays free of randomness. */
export type NewId = () => string;

/** Space between the right side of one step and the left side of the next. */
export const GAP = 80;
export const widthOf = (type: FlowNode['type'] | 'instruction') =>
  ({ start: 84, end: 74, agent: 240, gate: 104 })[type as string] ?? 200;

/** Instructions are not steps, so their cards need IDs that cannot clash with step IDs. */
export const cardId = (instructionId: string) => `item:${instructionId}`;
export const instructionIdOf = (canvasId: string) =>
  canvasId.startsWith('item:') ? canvasId.slice(5) : null;

export function mainFlow(project: Project): Flow {
  const flow = project.flows[0];
  if (!flow) throw new Error('The project has no workflow');
  return flow;
}

export const withFlow = (project: Project, change: Partial<Pick<Flow, 'nodes' | 'edges'>>) => ({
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

/** Steps that continue to exactly one other step. The rest have branches. */
const single = new Set<FlowNode['type']>(['start', 'agent', 'prompt', 'skill', 'mcp', 'subflow']);
export const hasOneNext = (node: FlowNode) => single.has(node.type);

export const nextEdge = (flow: Flow, from: string) =>
  flow.edges.find((edge) => edge.from === from && edge.kind === 'next');

/** Every step after the given one. Lines that go back for another attempt are not followed. */
export function downstream(edges: FlowEdge[], from: string) {
  const found = new Set<string>();
  const queue = [from];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const edge of edges) {
      if (edge.from !== id || edge.maxAttempts || found.has(edge.to)) continue;
      found.add(edge.to);
      queue.push(edge.to);
    }
  }
  return found;
}

/** Why two steps cannot be connected, or null when they can. */
export function connectProblem(project: Project, from: string, to: string): string | null {
  const flow = mainFlow(project);
  const source = flow.nodes.find((node) => node.id === from);
  const target = flow.nodes.find((node) => node.id === to);
  if (!source || !target) return 'Only steps can be connected.';
  if (from === to) return 'A step cannot lead to itself.';
  if (source.type === 'end') return 'End is the last step.';
  if (target.type === 'start') return 'Nothing can come before Start.';
  if (!hasOneNext(source)) return 'Branches cannot be edited yet.';
  const others = flow.edges.filter((edge) => edge !== nextEdge(flow, from));
  if (flow.edges.some((edge) => edge.from === from && edge.to === to)) {
    return 'These steps are already connected.';
  }
  if (downstream(others, to).has(from)) return 'This would make the workflow go round forever.';
  return null;
}

/** Connects two steps. A step has one next step, so an older line from it is replaced. */
export function connect(project: Project, from: string, to: string, newId: NewId): Project {
  if (connectProblem(project, from, to)) return project;
  const flow = mainFlow(project);
  const old = nextEdge(flow, from);
  const edges = flow.edges.filter((edge) => edge !== old);
  return withFlow(project, { edges: [...edges, { id: newId(), from, to, kind: 'next' }] });
}
