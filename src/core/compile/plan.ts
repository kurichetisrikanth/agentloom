import type { Agent, Flow, FlowNode, McpServer, Project, Skill } from '../model/project.ts';

type NodeOf<T extends FlowNode['type']> = Extract<FlowNode, { type: T }>;

export type AgentStep = { type: 'agent'; node: NodeOf<'agent'>; title: string; agent: Agent };
export type InlineStep =
  | { type: 'prompt'; node: NodeOf<'prompt'>; title: string }
  | { type: 'skill'; node: NodeOf<'skill'>; title: string; skill: Skill }
  | { type: 'mcp'; node: NodeOf<'mcp'>; title: string; server: McpServer };
export type Step = AgentStep | InlineStep;

/**
 * The main workflow in running order. Agents, workflow skill and run guide are all written
 * from this, so they cannot disagree.
 */
export type Plan =
  | { type: 'none' }
  | { type: 'line'; flow: Flow; steps: Step[] }
  | { type: 'unsupported'; flow: Flow; reason: string };

const laterNodes = {
  decision: 'a decision',
  ask: 'a question to the user',
  gate: 'an approval gate',
  subflow: 'a sub-flow',
};

export function planWorkflow(project: Project): Plan {
  const flow = project.flows[0];
  if (!flow) return { type: 'none' };
  // A workflow that is only partly understood is never exported: leaving out a gate would be unsafe.
  const unsupported = (reason: string): Plan => ({ type: 'unsupported', flow, reason });

  if (flow.nodes.every((node) => node.type === 'start' || node.type === 'end')) {
    return { type: 'none' };
  }
  if (flow.mode === 'coordinated') return unsupported('Coordinated mode');
  for (const node of flow.nodes) {
    if (node.type in laterNodes) {
      return unsupported(laterNodes[node.type as keyof typeof laterNodes]);
    }
  }
  if (flow.edges.some((edge) => edge.kind !== 'next')) return unsupported('branches');

  const starts = flow.nodes.filter((node) => node.type === 'start');
  const start = starts[0];
  if (!start || starts.length > 1) return unsupported('a workflow without exactly one Start');
  let current: FlowNode = start;
  const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
  const visited = new Set([start.id]);
  const steps: Step[] = [];
  while (current.type !== 'end') {
    const from: FlowNode = current;
    const outgoing = flow.edges.filter((edge) => edge.from === from.id);
    if (outgoing.length > 1) return unsupported('branches');
    const next = nodes.get(outgoing[0]?.to ?? '');
    if (!next) return unsupported('a workflow that does not reach End');
    if (visited.has(next.id)) return unsupported('a loop');
    visited.add(next.id);
    const step = toStep(project, next);
    if (step) steps.push(step);
    current = next;
  }
  if (visited.size < flow.nodes.length) return unsupported('steps that are not connected');
  if (flow.mode === 'guided' && steps[0]?.type !== 'agent') {
    return unsupported('a Guided workflow that does not start with an agent');
  }
  return { type: 'line', flow, steps };
}

/** Looks an item up by ID. The schema has already checked that it exists. */
export function byId<T extends { id: string }>(list: T[], id: string): T {
  const item = list.find((entry) => entry.id === id);
  if (!item) throw new Error(`Missing item ${id}`);
  return item;
}

function toStep(project: Project, node: FlowNode): Step | null {
  switch (node.type) {
    case 'agent': {
      const agent = byId(project.agents, node.agentId);
      return { type: 'agent', node, agent, title: node.title || agent.name };
    }
    case 'prompt':
      return { type: 'prompt', node, title: node.title };
    case 'skill': {
      const skill = byId(project.skills, node.skillId);
      return { type: 'skill', node, skill, title: skill.title };
    }
    case 'mcp': {
      const server = byId(project.mcpServers, node.serverId);
      return { type: 'mcp', node, server, title: `${server.name}: ${node.tool}` };
    }
    default:
      return null;
  }
}
