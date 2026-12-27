import { parseProject } from '../model/parse.ts';
import type { FlowNode, Project } from '../model/project.ts';
import {
  cardId,
  disconnected,
  instructionIdOf,
  mainFlow,
  type NewId,
  positionsOf,
  withFlow,
  withPositions,
  type XY,
} from './flow.ts';
import { freeSlug } from './items.ts';
import { unique } from './names.ts';

/** Start and End exist once. Sub-flows can be copied when they can be edited. */
const copies = (node: FlowNode) => !['start', 'end', 'subflow'].includes(node.type);

/** A small project holding only the chosen steps and cards, and everything they use. */
export function extract(project: Project, canvasIds: string[]): Project | null {
  const flow = mainFlow(project);
  const chosen = new Set(canvasIds);
  const nodes = flow.nodes
    .filter((node) => chosen.has(node.id) && copies(node))
    .map(({ groupId: _, ...node }) => node as FlowNode);
  const inside = new Set(nodes.map((node) => node.id));
  const used = new Set(
    nodes.flatMap((node) => {
      if (node.type === 'agent') return [node.agentId];
      if (node.type === 'skill') return [node.skillId];
      return node.type === 'mcp' ? [node.serverId] : [];
    }),
  );
  const agents = project.agents.filter((agent) => used.has(agent.id));
  for (const agent of agents) {
    for (const id of [...agent.instructionIds, ...agent.skillIds]) used.add(id);
    for (const { serverId } of agent.mcp) used.add(serverId);
  }
  for (const id of canvasIds) used.add(instructionIdOf(id) ?? '');
  const places = positionsOf(project);
  const cards = canvasIds.filter((id) => instructionIdOf(id));
  if (nodes.length + cards.length === 0) return null;
  return {
    ...project,
    agents,
    instructions: project.instructions.filter((item) => used.has(item.id)),
    skills: project.skills.filter((item) => used.has(item.id)),
    mcpServers: project.mcpServers.filter((item) => used.has(item.id)),
    flows: [
      {
        ...flow,
        nodes,
        edges: flow.edges.flatMap((edge) => {
          if (!inside.has(edge.from)) return [];
          if (edge.to && inside.has(edge.to)) return [edge];
          return edge.kind === 'next' ? [] : [disconnected(edge)];
        }),
        groups: [],
      },
    ],
    view: {
      positions: Object.fromEntries(
        [...inside, ...cards].flatMap((id) => (places[id] ? [[id, places[id]]] : [])),
      ),
    },
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Adds copies of the steps in a clip. Each copied agent is a new agent, but instructions, skills
 * and MCP servers this project already has are shared.
 */
export function paste(project: Project, clip: Project, offset: XY, newId: NewId) {
  let draft = project;
  // In the same project an item is shared even if it was edited after copying.
  const shared = (list: { id: string }[], item: { id: string }) =>
    list.some((other) => (clip.id === project.id ? other.id === item.id : same(other, item)));
  const ids = new Map<string, string>();
  const at = (id: string) => ids.get(id) ?? id;
  const cards = new Set(
    Object.keys(clip.view.positions).flatMap((id) => instructionIdOf(id) ?? []),
  );

  for (const server of clip.mcpServers) {
    const match = draft.mcpServers.find((item) => same({ ...item, id: '' }, { ...server, id: '' }));
    if (match) ids.set(server.id, match.id);
    else {
      ids.set(server.id, newId());
      draft = { ...draft, mcpServers: [...draft.mcpServers, { ...server, id: at(server.id) }] };
    }
  }
  for (const item of clip.instructions) {
    if (!cards.has(item.id) && shared(draft.instructions, item)) continue;
    ids.set(item.id, newId());
    const titles = draft.instructions.map((other) => other.title);
    const copy = {
      ...item,
      id: at(item.id),
      title: unique(item.title, titles, ' '),
      slug: freeSlug(draft, 'instructions', item.slug, 'instruction'),
    };
    draft = { ...draft, instructions: [...draft.instructions, copy] };
  }
  for (const item of clip.skills) {
    if (shared(draft.skills, item)) continue;
    ids.set(item.id, newId());
    const titles = draft.skills.map((other) => other.title);
    const copy = {
      ...item,
      id: at(item.id),
      title: unique(item.title, titles, ' '),
      slug: freeSlug(draft, 'skills', item.slug, item.kind),
    };
    draft = { ...draft, skills: [...draft.skills, copy] };
  }
  for (const agent of clip.agents) {
    ids.set(agent.id, newId());
    const names = draft.agents.map((other) => other.name);
    const copy = {
      ...agent,
      id: at(agent.id),
      name: unique(agent.name, names, ' '),
      slug: freeSlug(draft, 'agents', agent.slug, 'agent'),
      instructionIds: agent.instructionIds.map(at),
      skillIds: agent.skillIds.map(at),
      mcp: agent.mcp.map((entry) => ({ ...entry, serverId: at(entry.serverId) })),
    };
    draft = { ...draft, agents: [...draft.agents, copy] };
  }

  const source = mainFlow(clip);
  const steps = new Map(source.nodes.filter(copies).map((node) => [node.id, newId()]));
  const nodes = source.nodes.filter(copies).map((node): FlowNode => {
    const { groupId: _, ...rest } = node;
    const copy = { ...rest, id: steps.get(node.id) ?? node.id } as FlowNode;
    if (copy.type === 'agent') copy.agentId = at(copy.agentId);
    if (copy.type === 'skill') copy.skillId = at(copy.skillId);
    if (copy.type === 'mcp') copy.serverId = at(copy.serverId);
    return copy;
  });
  const edges = source.edges.flatMap((edge) => {
    const from = steps.get(edge.from);
    const to = edge.to && steps.get(edge.to);
    if (!from || (!to && edge.kind === 'next')) return [];
    return [{ ...edge, id: newId(), from, ...(to && { to }) }];
  });
  const flow = mainFlow(draft);
  draft = withFlow(draft, { nodes: [...flow.nodes, ...nodes], edges: [...flow.edges, ...edges] });

  const moved: Record<string, XY> = {};
  for (const [id, { x, y }] of Object.entries(clip.view.positions)) {
    const instructionId = instructionIdOf(id);
    const copy = instructionId ? cardId(at(instructionId)) : steps.get(id);
    if (copy) moved[copy] = { x: x + offset.x, y: y + offset.y };
  }
  return { project: withPositions(draft, moved), ids: Object.keys(moved) };
}

const MARK = 'agentloom-clip';
export const clipToText = (clip: Project) => JSON.stringify({ [MARK]: clip });

/** Reads steps from the clipboard. Null for any other text. */
export function clipFromText(text: string): Project | null {
  try {
    const result = parseProject(JSON.parse(text)?.[MARK]);
    return result.ok && result.project.flows.length === 1 ? result.project : null;
  } catch {
    return null;
  }
}
