import { exitName, exitsOf, isInLoop, runningOrder } from '../model/graph.ts';
import type {
  Agent,
  Flow,
  FlowEdge,
  FlowNode,
  McpServer,
  Project,
  Skill,
} from '../model/project.ts';

type NodeOf<T extends FlowNode['type']> = Extract<FlowNode, { type: T }>;

type Base = {
  title: string;
  /** What the exported text calls the step. Steps of a sub-flow have two parts, such as "3.1". */
  number: string;
  exits: Exit[];
  /** The sub-flow that the step belongs to. */
  part?: Flow | undefined;
  /** The step that uses that sub-flow. The same sub-flow can be used more than once. */
  use?: string | undefined;
};
export type AgentStep = Base & { type: 'agent'; node: NodeOf<'agent'>; agent: Agent };
export type InlineStep =
  | (Base & { type: 'prompt'; node: NodeOf<'prompt'> })
  | (Base & { type: 'skill'; node: NodeOf<'skill'>; skill: Skill })
  | (Base & { type: 'mcp'; node: NodeOf<'mcp'>; server: McpServer });
export type BranchStep =
  | (Base & { type: 'decision'; node: NodeOf<'decision'> })
  | (Base & { type: 'ask'; node: NodeOf<'ask'> });
export type GateStep = Base & { type: 'gate'; node: NodeOf<'gate'> };
/** Comes right before its own steps. Not used in Guided workflows, which join them to the rest. */
export type SubflowStep = Base & { type: 'subflow'; node: NodeOf<'subflow'>; flow: Flow };
export type Step = AgentStep | InlineStep | BranchStep | GateStep | SubflowStep;

/** A way out of a step. `to` is null when it leads nowhere, which blocks export. */
export type Exit = {
  kind: FlowEdge['kind'];
  name: string;
  condition?: string | undefined;
  otherwise: boolean;
  to: Step | 'end' | null;
  /** How often this way may be taken. Set only when it is part of a loop. */
  limit?: number | undefined;
  /** The line on the canvas. */
  line?: string | undefined;
};

/**
 * The main workflow, with its steps in reading order. Agents, workflow skill and run guide are all
 * written from this, so they cannot disagree.
 */
export type Plan = { type: 'none' } | { type: 'steps'; flow: Flow; steps: Step[] };
export type StepsPlan = Extract<Plan, { type: 'steps' }>;

/** Whether a workflow has any steps besides Start and End. */
export const hasSteps = (flow: Flow) =>
  flow.nodes.some((node) => node.type !== 'start' && node.type !== 'end');

export function planWorkflow(project: Project): Plan {
  const flow = project.flows[0];
  if (!flow || !hasSteps(flow)) return { type: 'none' };
  const links: (() => void)[] = [];
  const steps = expand(project, flow, null, () => 'end', links);
  // Only now does every step that a line can lead to exist.
  for (const link of links) link();
  // In a Guided workflow the steps of sub-flows count like all others.
  if (flow.mode === 'guided') {
    steps.forEach((step, i) => {
      step.number = String(i + 1);
    });
  }
  return { type: 'steps', flow, steps };
}

type Target = Exit['to'];
/** A sub-flow at the place where it is used: `number` is the number of that step. */
type Part = { flow: Flow; number: string; use: string };

/**
 * Every step that can be reached, each one before the steps it leads to, apart from loops. The steps
 * of a sub-flow are put where it is used, and its End leads to whatever `leave` gives. `links` gets
 * the work that has to wait until all steps are there.
 */
function expand(
  project: Project,
  flow: Flow,
  part: Part | null,
  leave: () => Target,
  links: (() => void)[],
): Step[] {
  const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
  const entries = new Map<string, Target>();
  const target = (id = ''): Target =>
    nodes.get(id)?.type === 'end' ? leave() : (entries.get(id) ?? null);
  const exitsFrom = (node: FlowNode) => exitsOf(flow, node.id);

  const steps: Step[] = [];
  const own: Step[] = [];
  let count = 0;
  for (const node of runningOrder(flow)) {
    const number = `${part ? `${part.number}.` : ''}${count + 1}`;
    const step = toStep(project, node);
    if (!step) continue;
    if (step.type === 'subflow') {
      // One level deep. Validation reports a sub-flow inside a sub-flow.
      if (part) continue;
      const inside = { flow: step.flow, number, use: node.id };
      const onward = () => target(exitsFrom(node)[0]?.to);
      const inner = expand(project, step.flow, inside, onward, links);
      const enter = inner[0] ?? null;
      step.exits = [{ kind: 'next', name: '', otherwise: false, to: enter }];
      const isJoined = flow.mode === 'guided';
      entries.set(node.id, isJoined ? enter : step);
      steps.push(...(isJoined ? [] : [step]), ...inner);
    } else {
      entries.set(node.id, step);
      steps.push(step);
      own.push(step);
    }
    count++;
    step.number = number;
    step.part = part?.flow;
    step.use = part?.use;
  }

  links.push(() => {
    for (const step of own) {
      step.exits = exitsFrom(step.node).map((edge) => ({
        kind: edge.kind,
        name: exitName(edge),
        condition: edge.condition,
        otherwise: !!edge.otherwise,
        to: target(edge.to),
        limit: isInLoop(flow.edges, edge) ? edge.maxAttempts : undefined,
        line: edge.id,
      }));
    }
  });
  return steps;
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
      return project.flows.find((flow) => flow.id === node.flowId)?.name ?? 'Missing sub-flow';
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
    case 'gate':
      return { ...base, type: 'gate', node };
    case 'subflow': {
      const flow = project.flows.find((item) => item.id === node.flowId);
      return flow ? { ...base, type: 'subflow', node, flow } : null;
    }
    default:
      return null;
  }
}
