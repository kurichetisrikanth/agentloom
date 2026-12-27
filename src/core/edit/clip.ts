import { parseProject } from '../model/parse.ts';
import type { Flow, FlowNode, Project } from '../model/project.ts';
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
import { groupCardId } from './groups.ts';
import { freeSlug, itemOf } from './items.ts';
import { unique } from './names.ts';

/** Start and End exist once in every workflow. */
const copies = (node: FlowNode) => node.type !== 'start' && node.type !== 'end';

/** The library items that some steps use. */
const usedBy = (nodes: FlowNode[]) => new Set(nodes.flatMap((node) => itemOf(node) ?? []));

/** A small project holding only the chosen steps and cards, and everything they use. */
export function extract(project: Project, canvasIds: string[]): Project | null {
  const flow = mainFlow(project);
  const chosen = new Set(canvasIds);
  const groups = flow.groups.filter((group) => chosen.has(groupCardId(group.id)));
  const inGroup = (node: FlowNode) => groups.some((group) => group.id === node.groupId);
  const nodes = flow.nodes
    .filter((node) => (chosen.has(node.id) || inGroup(node)) && copies(node))
    .map((node) => {
      const { groupId: _, ...rest } = node;
      return inGroup(node) ? node : (rest as FlowNode);
    });
  const inside = new Set(nodes.map((node) => node.id));
  const flowIds = usedBy(nodes);
  const subflows = project.flows.filter((item) => item !== flow && flowIds.has(item.id));
  const used = usedBy([...nodes, ...subflows.flatMap((item) => item.nodes)]);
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
        groups,
      },
      ...subflows,
    ],
    view: {
      positions: Object.fromEntries(
        [
          ...[...inside, ...cards].map((id) => [id, places[id]]),
          ...subflows.flatMap(({ nodes }) =>
            nodes.map(({ id }) => [id, project.view.positions[id]]),
          ),
        ].filter(([, place]) => place),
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
  const [source, ...others] = clip.flows;
  if (!source) return { project, ids: [] };
  const subflows = others.filter((item) => !shared(draft.flows, item));
  // The agents of a shared sub-flow are already here.
  const needed = usedBy([source, ...subflows].flatMap((item) => item.nodes));
  for (const agent of clip.agents.filter((item) => needed.has(item.id))) {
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

  const steps = new Map<string, string>();
  /** The same steps and lines with new IDs. */
  const copyOf = (flow: Flow, isWhole: boolean) => {
    const chosen = isWhole ? flow.nodes : flow.nodes.filter(copies);
    for (const { id } of chosen) steps.set(id, newId());
    const groups = flow.groups.map((group) => {
      ids.set(group.id, newId());
      return { ...group, id: at(group.id) };
    });
    const nodes = chosen.map((node): FlowNode => {
      const copy = { ...node, id: steps.get(node.id) ?? node.id };
      if (copy.groupId) copy.groupId = at(copy.groupId);
      if (copy.type === 'agent') copy.agentId = at(copy.agentId);
      if (copy.type === 'skill') copy.skillId = at(copy.skillId);
      if (copy.type === 'mcp') copy.serverId = at(copy.serverId);
      if (copy.type === 'subflow') copy.flowId = at(copy.flowId);
      return copy;
    });
    const edges = flow.edges.flatMap(({ to: end, ...edge }) => {
      const from = steps.get(edge.from);
      const to = end && steps.get(end);
      if (!from || (!to && edge.kind === 'next')) return [];
      return [{ ...edge, id: newId(), from, ...(to && { to }) }];
    });
    return { nodes, edges, groups };
  };

  for (const item of subflows) {
    ids.set(item.id, newId());
    const names = draft.flows.map((other) => other.name);
    const copy = {
      ...item,
      ...copyOf(item, true),
      id: at(item.id),
      name: unique(item.name, names, ' '),
      slug: freeSlug(draft, 'skills', item.slug, 'workflow'),
    };
    draft = { ...draft, flows: [...draft.flows, copy] };
  }
  const { nodes, edges, groups } = copyOf(source, false);
  const flow = mainFlow(draft);
  draft = withFlow(draft, {
    nodes: [...flow.nodes, ...nodes],
    edges: [...flow.edges, ...edges],
    groups: [...flow.groups, ...groups],
  });

  const moved: Record<string, XY> = {};
  const own = new Set(source.nodes.map((node) => node.id));
  for (const [id, { x, y }] of Object.entries(clip.view.positions)) {
    const instructionId = instructionIdOf(id);
    const copy = instructionId ? cardId(at(instructionId)) : steps.get(id);
    const by = instructionId || own.has(id) ? offset : { x: 0, y: 0 };
    if (copy) moved[copy] = { x: x + by.x, y: y + by.y };
  }
  const added = [
    ...nodes.filter((node) => !node.groupId).map((node) => node.id),
    ...groups.map((group) => groupCardId(group.id)),
    ...[...cards].map((id) => cardId(at(id))),
  ];
  return { project: withPositions(draft, moved), ids: added };
}

const MARK = 'agentloom-clip';
export const clipToText = (clip: Project) => JSON.stringify({ [MARK]: clip });

/** Reads steps from the clipboard. Null for any other text. */
export function clipFromText(text: string): Project | null {
  try {
    const result = parseProject(JSON.parse(text)?.[MARK]);
    return result.ok && result.project.flows.length > 0 ? result.project : null;
  } catch {
    return null;
  }
}
