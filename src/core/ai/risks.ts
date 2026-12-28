import { list } from '../compile/markdown.ts';
import { reach } from '../model/graph.ts';
import type { Agent, BuiltInTool, Flow, Project } from '../model/project.ts';
import { riskyTools } from './units.ts';

/** Something the user has to agree to on its own. The ID is the same for the same risk. */
export type Risk = { id: string; text: string };

const abilities: Partial<Record<BuiltInTool, string>> = {
  edit: 'edit files',
  execute: 'run commands',
  agent: 'start other agents',
};

const mcpText = (tools: '*' | string[]) =>
  tools === '*' ? 'every tool' : `the tool${tools.length === 1 ? '' : 's'} ${list(tools)}`;

/** What an agent could already do that needs care, in words. */
function powers(agent: Agent): string[] {
  const tools = agent.tools.flatMap((tool) => abilities[tool] ?? []);
  return [...tools, ...(agent.mcp.length > 0 ? ['use MCP tools'] : [])];
}

const startOf = (flow: Flow) => flow.nodes.find((node) => node.type === 'start')?.id ?? '';

/** The steps that can run although this gate was never approved. */
const withoutApproval = (flow: Flow, gateId: string) =>
  reach(
    flow.edges.filter((edge) => edge.from !== gateId || edge.kind !== 'approved'),
    startOf(flow),
  );

/** The steps, other than End, that this gate holds back. */
function heldBack(flow: Flow, gateId: string): string[] {
  const all = reach(flow.edges, startOf(flow));
  const free = withoutApproval(flow, gateId);
  return flow.nodes
    .filter(({ id, type }) => type !== 'end' && all.has(id) && !free.has(id))
    .map((node) => node.id);
}

const gatesOf = (flow: Flow | undefined) =>
  (flow?.nodes ?? []).flatMap((node) => (node.type === 'gate' ? [node] : []));

function toolRisks(before: Project, after: Project): Risk[] {
  const risks: Risk[] = [];
  for (const agent of after.agents) {
    const old = before.agents.find((item) => item.id === agent.id);
    for (const tool of riskyTools) {
      if (!agent.tools.includes(tool) || old?.tools.includes(tool)) continue;
      risks.push({
        id: `tool ${agent.id} ${tool}`,
        text: `${agent.name} could ${abilities[tool]}.`,
      });
    }
    for (const { serverId, tools } of agent.mcp) {
      const had = old?.mcp.find((entry) => entry.serverId === serverId)?.tools;
      const more = had === '*' ? [] : tools === '*' ? '*' : tools.filter((t) => !had?.includes(t));
      if (more.length === 0) continue;
      const server = after.mcpServers.find((item) => item.id === serverId)?.name;
      risks.push({
        id: `mcp ${agent.id} ${serverId} ${more}`,
        text: `${agent.name} could use ${mcpText(more)} of the MCP server ${server}.`,
      });
    }
  }
  return risks;
}

function stepRisks(before: Project, after: Project): Risk[] {
  const risks: Risk[] = [];
  const old = new Map(before.flows.flatMap((flow) => flow.nodes).map((node) => [node.id, node]));
  for (const node of after.flows.flatMap((flow) => flow.nodes)) {
    const was = old.get(node.id);
    if (node.type === 'mcp') {
      const isSame =
        was?.type === 'mcp' && was.serverId === node.serverId && was.tool === node.tool;
      if (isSame) continue;
      const server = after.mcpServers.find((item) => item.id === node.serverId)?.name;
      risks.push({
        id: `mcp-step ${node.id} ${node.tool}`,
        text: `A step uses the tool ${node.tool} of the MCP server ${server}.`,
      });
    }
    if (node.type === 'agent' && !(was?.type === 'agent' && was.agentId === node.agentId)) {
      // What a new agent can do is a risk of its own.
      const agent = before.agents.find((item) => item.id === node.agentId);
      const can = agent ? powers(agent) : [];
      if (!agent || can.length === 0) continue;
      risks.push({
        id: `use ${node.id} ${agent.id}`,
        text: `${agent.name} gets another step, and it can ${list(can)}.`,
      });
    }
  }
  return risks;
}

function gateRisks(before: Project, after: Project): Risk[] {
  const risks: Risk[] = [];
  for (const flow of before.flows) {
    const now = after.flows.find((item) => item.id === flow.id);
    if (!now) continue;
    for (const gate of gatesOf(flow)) {
      const left = gatesOf(now).find((node) => node.id === gate.id);
      if (!left) {
        risks.push({ id: `gate ${gate.id}`, text: `The approval "${gate.title}" goes away.` });
        continue;
      }
      if (gate.strength === 'strict' && left.strength === 'ask') {
        risks.push({
          id: `strength ${gate.id}`,
          text: `The approval "${gate.title}" is no longer Strict.`,
        });
      }
      const free = withoutApproval(now, gate.id);
      const passed = heldBack(flow, gate.id).filter((id) => free.has(id));
      if (passed.length === 0) continue;
      const count = passed.length === 1 ? 'A step' : `${passed.length} steps`;
      risks.push({
        id: `around ${gate.id}`,
        text: `${count} could run without the approval "${gate.title}".`,
      });
    }
    // A sub-flow brings its own gates.
    for (const node of flow.nodes) {
      if (node.type !== 'subflow' || now.nodes.some((item) => item.id === node.id)) continue;
      for (const gate of gatesOf(before.flows.find((item) => item.id === node.flowId))) {
        risks.push({
          id: `gate ${node.id} ${gate.id}`,
          text: `The approval "${gate.title}" in a sub-flow goes away.`,
        });
      }
    }
  }
  return risks;
}

/**
 * What the user must decide in person: more tools for an agent, an MCP tool, and every way in which
 * an approval gets weaker. It compares two projects, so it does not matter which changes caused it.
 */
export const risksOf = (before: Project, after: Project): Risk[] => [
  ...toolRisks(before, after),
  ...stepRisks(before, after),
  ...gateRisks(before, after),
];
