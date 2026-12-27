import { exitName, exitsOf, isInLoop } from '../model/graph.ts';
import type { Agent, Flow, FlowNode, McpServer, Project, Skill } from '../model/project.ts';

type NodeOf<T extends FlowNode['type']> = Extract<FlowNode, { type: T }>;

/** `number` is what the exported text calls the step. */
type Base = { title: string; number: string; exits: Exit[] };
export type AgentStep = Base & { type: 'agent'; node: NodeOf<'agent'>; agent: Agent };
export type InlineStep =
  | (Base & { type: 'prompt'; node: NodeOf<'prompt'> })
  | (Base & { type: 'skill'; node: NodeOf<'skill'>; skill: Skill })
  | (Base & { type: 'mcp'; node: NodeOf<'mcp'>; server: McpServer });
export type BranchStep =
  | (Base & { type: 'decision'; node: NodeOf<'decision'> })
  | (Base & { type: 'ask'; node: NodeOf<'ask'> });
export type Step = AgentStep | InlineStep | BranchStep;

/** A way out of a step. `to` is null when it leads nowhere, which blocks export. */
export type Exit = {
  name: string;
  condition?: string | undefined;
  otherwise: boolean;
  to: Step | 'end' | null;
  /** How often this way may be taken. Set only when it is part of a loop. */
  limit?: number | undefined;
};

/**
 * The main workflow, with its steps in reading order. Agents, workflow skill and run guide are all
 * written from this, so they cannot disagree.
 */
export type Plan =
  | { type: 'none' }
  | { type: 'steps'; flow: Flow; steps: Step[] }
  | { type: 'unsupported'; flow: Flow; reason: string };
export type StepsPlan = Extract<Plan, { type: 'steps' }>;

const laterNodes = {
  gate: 'an approval gate',
  subflow: 'a sub-flow',
};

/** Whether a workflow has any steps besides Start and End. */
export const hasSteps = (flow: Flow) =>
  flow.nodes.some((node) => node.type !== 'start' && node.type !== 'end');

export function planWorkflow(project: Project): Plan {
  const flow = project.flows[0];
  if (!flow || !hasSteps(flow)) return { type: 'none' };
  // A workflow that is only partly understood is never exported: leaving out a gate would be unsafe.
  const unsupported = (reason: string): Plan => ({ type: 'unsupported', flow, reason });
  if (flow.mode === 'coordinated') return unsupported('Coordinated mode');
  for (const node of flow.nodes) {
    if (node.type in laterNodes) {
      return unsupported(laterNodes[node.type as keyof typeof laterNodes]);
    }
  }
  return { type: 'steps', flow, steps: stepsOf(project, flow) };
}

/** Every step that can be reached, each one before the steps it leads to, apart from loops. */
function stepsOf(project: Project, flow: Flow): Step[] {
  const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
  const start = flow.nodes.find((node) => node.type === 'start');
  const steps = new Map<string, Step>();
  const order: Step[] = [];
  const visit = (node: FlowNode) => {
    const step = toStep(project, node);
    if (step) steps.set(node.id, step);
    // Backwards, because the list is turned around at the end.
    for (const { to = '' } of exitsOf(flow, node.id).reverse()) {
      const next = nodes.get(to);
      if (next && !steps.has(to) && next.type !== 'start') visit(next);
    }
    if (step) order.push(step);
  };
  if (start) visit(start);
  const target = (id: string | undefined) => {
    const node = nodes.get(id ?? '');
    return node?.type === 'end' ? 'end' : (steps.get(id ?? '') ?? null);
  };
  order.reverse().forEach((step, i) => {
    step.number = String(i + 1);
    const exits = exitsOf(flow, step.node.id);
    step.exits = exits.map((edge) => ({
      name: exitName(edge),
      condition: edge.condition,
      otherwise: !!edge.otherwise,
      to: target(edge.to),
      limit: isInLoop(flow.edges, edge) ? edge.maxAttempts : undefined,
    }));
  });
  return order;
}

/** Where a step with one way out leads. */
export const nextOf = (step: Step) => step.exits[0]?.to ?? null;

/** Looks an item up by ID. The schema has already checked that it exists. */
export function byId<T extends { id: string }>(list: T[], id: string): T {
  const item = list.find((entry) => entry.id === id);
  if (!item) throw new Error(`Missing item ${id}`);
  return item;
}

/** What a step is called in the exported files and in messages. */
export function titleOf(project: Project, node: FlowNode): string {
  switch (node.type) {
    case 'agent':
      return node.title || byId(project.agents, node.agentId).name;
    case 'skill':
      return byId(project.skills, node.skillId).title;
    case 'mcp':
      return `${byId(project.mcpServers, node.serverId).name}: ${node.tool}`;
    case 'decision':
    case 'ask':
      return node.question;
    case 'subflow':
      return byId(project.flows, node.flowId).name;
    case 'start':
      return 'Start';
    case 'end':
      return 'End';
    default:
      return node.title;
  }
}

function toStep(project: Project, node: FlowNode): Step | null {
  const base: Base = { title: titleOf(project, node), number: '', exits: [] };
  switch (node.type) {
    case 'agent':
      return { ...base, type: 'agent', node, agent: byId(project.agents, node.agentId) };
    case 'prompt':
      return { ...base, type: 'prompt', node };
    case 'skill':
      return { ...base, type: 'skill', node, skill: byId(project.skills, node.skillId) };
    case 'mcp':
      return { ...base, type: 'mcp', node, server: byId(project.mcpServers, node.serverId) };
    case 'decision':
      return { ...base, type: 'decision', node };
    case 'ask':
      return { ...base, type: 'ask', node };
    default:
      return null;
  }
}
