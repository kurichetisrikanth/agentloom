import { DEFAULT_ATTEMPTS, exitsOf, hasOneNext, isBranching } from '../model/graph.ts';
import type {
  Agent,
  Flow,
  FlowEdge,
  FlowNode,
  Instruction,
  McpServer,
  Project,
  Skill,
} from '../model/project.ts';
import {
  cardId,
  disconnected,
  downstream,
  GAP,
  inFlow,
  instructionIdOf,
  mainFlow,
  type NewId,
  nextEdge,
  positionsOf,
  widthOf,
  withFlow,
  withPositions,
  type XY,
} from './flow.ts';
import { groupIdOf, ungroup } from './groups.ts';
import { slugify, unique } from './names.ts';

/** Steps that choose what comes next. They live only in the workflow, not in the library. */
export type LogicKind = 'decision' | 'ask' | 'gate';
export type StepKind = Exclude<LibraryKind, 'instruction'> | LogicKind | 'subflow';
export type LibraryKind = 'agent' | 'instruction' | 'prompt' | 'skill' | 'mcp';
/** A step to place. With an ID it uses an item that already exists. */
export type StepSource = { kind: StepKind; id?: string };
/** Something to place or attach. With an ID it is an item that already exists. */
export type Source = { kind: LibraryKind; id?: string };
/** A project after a change, and what to select on the canvas. */
export type Edited = { project: Project; id: string };

const labels: Record<LibraryKind, string> = {
  agent: 'Agent',
  instruction: 'Instruction',
  prompt: 'Prompt',
  skill: 'Skill',
  mcp: 'MCP server',
};
/** What an item is called in the middle of a sentence. */
export const nounOf = (kind: LibraryKind) =>
  kind === 'mcp' ? 'MCP server' : labels[kind].toLowerCase();

const slugsOf = {
  agents: (project: Project) => project.agents.map((item) => item.slug),
  instructions: (project: Project) => project.instructions.map((item) => item.slug),
  // A workflow becomes a skill too, so the two share their names.
  skills: (project: Project) => [...project.skills, ...project.flows].map((item) => item.slug),
};
type ListName = keyof typeof slugsOf;

export const freeSlug = (project: Project, list: ListName, name: string, fallback: string) =>
  unique(slugify(name) || fallback, slugsOf[list](project), '-');

export function newProject(id: string): Project {
  const name = 'Untitled project';
  return {
    schemaVersion: 1,
    id,
    name,
    target: {
      profile: 'copilot-harness',
      handoff: 'manual',
      allowedModels: [],
      includeMcpJson: false,
    },
    agents: [],
    instructions: [],
    skills: [],
    mcpServers: [],
    flows: [
      {
        id: 'main',
        slug: slugify(name),
        name,
        description: '',
        mode: 'command',
        nodes: [
          { id: 'start', type: 'start' },
          { id: 'end', type: 'end' },
        ],
        edges: [{ id: 'first', from: 'start', to: 'end', kind: 'next' }],
        groups: [],
      },
    ],
    view: { positions: { start: { x: 0, y: 0 }, end: { x: 400, y: 0 } } },
  };
}

function createAgent(project: Project, newId: NewId) {
  const name = unique(
    labels.agent,
    project.agents.map((item) => item.name),
    ' ',
  );
  const agent: Agent = {
    id: newId(),
    slug: freeSlug(project, 'agents', name, 'agent'),
    name,
    description: '',
    role: '',
    instructionIds: [],
    skillIds: [],
    tools: ['read', 'search'],
    mcp: [],
  };
  return { project: { ...project, agents: [...project.agents, agent] }, id: agent.id };
}

function createInstruction(project: Project, scope: Instruction['scope'], newId: NewId) {
  const title = unique(
    labels.instruction,
    project.instructions.map((item) => item.title),
    ' ',
  );
  const instruction: Instruction = {
    id: newId(),
    slug: freeSlug(project, 'instructions', title, 'instruction'),
    title,
    body: '',
    scope,
  };
  return {
    project: { ...project, instructions: [...project.instructions, instruction] },
    id: instruction.id,
  };
}

function createSkill(project: Project, kind: Skill['kind'], newId: NewId) {
  const title = unique(
    labels[kind],
    project.skills.map((item) => item.title),
    ' ',
  );
  const skill: Skill = {
    id: newId(),
    slug: freeSlug(project, 'skills', title, kind),
    title,
    kind,
    description: '',
    body: '',
  };
  return { project: { ...project, skills: [...project.skills, skill] }, id: skill.id };
}

/** The app cannot see the servers at work, so names start as placeholders the run guide lists. */
function createServer(project: Project, newId: NewId) {
  const taken = new Set(project.mcpServers.map((item) => item.name));
  let name = '{{MCP_SERVER}}';
  for (let n = 2; taken.has(name); n++) name = `{{MCP_SERVER_${n}}}`;
  const server: McpServer = { id: newId(), name, connection: { type: 'existing' } };
  return { project: { ...project, mcpServers: [...project.mcpServers, server] }, id: server.id };
}

/** An empty workflow to use as one step. Its steps get their own IDs, because positions use them. */
function createSubflow(project: Project, newId: NewId) {
  const names = project.flows.map((item) => item.name);
  const name = unique('Sub-flow', names, ' ');
  const [id, start, end] = [newId(), newId(), newId()];
  const flow: Flow = {
    id,
    slug: freeSlug(project, 'skills', name, 'workflow'),
    name,
    description: '',
    mode: 'command',
    nodes: [
      { id: start, type: 'start' },
      { id: end, type: 'end' },
    ],
    edges: [{ id: newId(), from: start, to: end, kind: 'next' }],
    groups: [],
  };
  const draft = { ...project, flows: [...project.flows, flow] };
  return {
    project: withPositions(draft, { [start]: { x: 0, y: 0 }, [end]: { x: 400, y: 0 } }),
    id,
  };
}

export const setScope = (project: Project, id: string, scope: Instruction['scope']): Project => ({
  ...project,
  instructions: project.instructions.map((item) => (item.id === id ? { ...item, scope } : item)),
});

/** Where a new step goes: at a point, on a line, or after a step. */
export type Place = { at?: XY; edgeId?: string; after?: string; groupId?: string };

/** The nearest step that produces something, looking back from a line. A gate sends work back to it. */
export function workBefore(flow: Flow, line: FlowEdge | undefined): string | undefined {
  const seen = new Set<string>();
  for (let edge = line; edge && !seen.has(edge.from); ) {
    const { from } = edge;
    seen.add(from);
    const node = flow.nodes.find((item) => item.id === from);
    if (!node || node.type === 'start') return undefined;
    if (!isBranching(node)) return node.id;
    edge = flow.edges.find((item) => item.to === from && !item.maxAttempts);
  }
  return undefined;
}

/** The ways out of a new step. The first one takes over the line the step was placed on. */
function exitsFor(
  flow: Flow,
  node: FlowNode,
  line: FlowEdge | undefined,
  newId: NewId,
): FlowEdge[] {
  const exit = (kind: FlowEdge['kind'], to: string | undefined, rest: Partial<FlowEdge> = {}) => ({
    id: newId(),
    from: node.id,
    kind,
    ...rest,
    ...(to && { to }),
  });
  const next = line?.to;
  switch (node.type) {
    case 'decision':
      return [
        exit('branch', next, { label: 'Yes' }),
        exit('branch', undefined, { label: 'Otherwise', otherwise: true }),
      ];
    case 'ask': {
      const end = flow.nodes.find((item) => item.type === 'end')?.id;
      return [exit('branch', next, { label: 'Continue' }), exit('branch', end, { label: 'Stop' })];
    }
    case 'gate': {
      const back = workBefore(flow, line);
      return [
        exit('approved', next),
        exit('rejected', back, back ? { maxAttempts: DEFAULT_ATTEMPTS } : {}),
      ];
    }
    default:
      return next ? [exit('next', next)] : [];
  }
}

export function addStep(project: Project, source: StepSource, place: Place, newId: NewId): Edited {
  let draft = project;
  const id = newId();
  let node: FlowNode;
  if (source.kind === 'decision') {
    node = { id, type: 'decision', question: 'Is the result good enough?' };
  } else if (source.kind === 'ask') {
    node = { id, type: 'ask', question: 'What would you like next?' };
  } else if (source.kind === 'gate') {
    node = { id, type: 'gate', title: 'Approve result', checklist: [], strength: 'ask' };
  } else if (source.kind === 'subflow') {
    const part = source.id ? { project, id: source.id } : createSubflow(project, newId);
    draft = part.project;
    node = { id, type: 'subflow', flowId: part.id };
  } else if (source.kind === 'agent') {
    const agent = source.id ? { project, id: source.id } : createAgent(project, newId);
    draft = agent.project;
    node = { id, type: 'agent', agentId: agent.id, task: '' };
  } else if (source.kind === 'mcp') {
    // Names are entered once and reused, so a new step starts with the server used last.
    const known = source.id ?? project.mcpServers.at(-1)?.id;
    const server = known ? { project, id: known } : createServer(project, newId);
    draft = server.project;
    node = { id, type: 'mcp', serverId: server.id, tool: '{{MCP_TOOL}}', task: '' };
  } else if (source.id || source.kind === 'skill') {
    const skill = source.id ? { project, id: source.id } : createSkill(project, 'skill', newId);
    draft = skill.project;
    node = { id, type: 'skill', skillId: skill.id };
  } else {
    const titles = mainFlow(project).nodes.flatMap((n) => (n.type === 'prompt' ? [n.title] : []));
    node = { id, type: 'prompt', title: unique(labels.prompt, titles, ' '), text: '' };
  }

  const flow = mainFlow(draft);
  const before = flow.nodes.find((n) => n.id === place.after);
  const line =
    flow.edges.find((edge) => edge.id === place.edgeId) ?? (before && freeExit(flow, before));
  const previous = line?.from;
  // A step between two steps of a group belongs to the group too.
  const ends = [line?.from, line?.to].map((end) => flow.nodes.find((n) => n.id === end)?.groupId);
  const groupId = place.groupId ?? (ends[0] === ends[1] ? ends[0] : undefined);
  if (groupId && flow.groups.some((group) => group.id === groupId)) node = { ...node, groupId };
  const edges = flow.edges
    .map((edge) => (edge.id === line?.id ? { ...edge, to: id } : edge))
    .concat(line && !flow.edges.includes(line) ? [{ ...line, id: newId(), to: id }] : [])
    .concat(exitsFor(flow, node, line, newId));
  draft = withFlow(draft, { nodes: [...flow.nodes, node], edges });

  const places = positionsOf(project);
  const anchor = previous ?? before?.id;
  const anchorNode = flow.nodes.find((n) => n.id === anchor);
  const from = anchorNode && places[anchorNode.id];
  const at =
    place.at ?? (from && anchorNode ? beside(flow, anchorNode, from, line) : { x: 0, y: 0 });
  const moved: Record<string, XY> = { [id]: at };
  const next = line?.to;
  if (next && next !== previous && !line.maxAttempts) {
    // Make room: everything after the new step moves right by the same amount.
    const shift = at.x + widthOf(node.type) + GAP - (places[next]?.x ?? 0);
    for (const later of shift > 0 ? downstream(edges, id) : []) {
      const position = places[later];
      if (position) moved[later] = { x: position.x + shift, y: position.y };
    }
  }
  return { project: withPositions(draft, moved), id };
}

/** The way out that a new step takes when it is added after a step. */
export function freeExit(flow: Flow, node: FlowNode): FlowEdge | undefined {
  if (node.type === 'end') return undefined;
  if (hasOneNext(node)) {
    return nextEdge(flow, node.id) ?? { id: '', from: node.id, kind: 'next' };
  }
  const exits = exitsOf(flow, node.id);
  return exits.find((edge) => !edge.to) ?? exits.find((edge) => edge.kind === 'approved');
}

/** To the right of a step. Branches are spread out, and steps on a line that goes back go below. */
export function beside(flow: Flow, node: FlowNode, from: XY, line: FlowEdge | undefined): XY {
  const exits = exitsOf(flow, node.id);
  const i = Math.max(
    0,
    exits.findIndex((edge) => edge.id === line?.id),
  );
  const spread = node.type === 'gate' ? i * 220 : (i - (Math.max(1, exits.length) - 1) / 2) * 180;
  return {
    x: from.x + widthOf(node.type) + GAP,
    y: from.y + spread + (line?.maxAttempts && line.to ? 220 : 0),
  };
}

/** Why an instruction cannot apply to the whole project, or null when it can. */
export function placeInstructionProblem(project: Project, id: string | undefined): string | null {
  const instruction = project.instructions.find((item) => item.id === id);
  if (!instruction) return null;
  if (instruction.scope.type !== 'attached')
    return `${instruction.title} is already on the canvas.`;
  const user = project.agents.find((agent) => agent.instructionIds.includes(instruction.id));
  return user
    ? `${instruction.title} is attached to ${user.name}. Drop it on another agent to share it.`
    : null;
}

/** Puts an instruction on the canvas, where it applies to the whole project. */
export function placeInstruction(
  project: Project,
  id: string | undefined,
  at: XY,
  newId: NewId,
): Edited {
  const placed = id
    ? { project: setScope(project, id, { type: 'repository' }), id }
    : createInstruction(project, { type: 'repository' }, newId);
  const card = cardId(placed.id);
  return { project: withPositions(placed.project, { [card]: at }), id: card };
}

/** Why an item cannot be attached to an agent, or null when it can. */
export function attachProblem(project: Project, agentId: string, source: Source): string | null {
  const agent = project.agents.find((item) => item.id === agentId);
  if (!agent) return 'Only agents can carry other items.';
  if (source.kind === 'agent') return 'An agent cannot carry another agent.';
  const carried = [
    ...agent.instructionIds,
    ...agent.skillIds,
    ...agent.mcp.map((entry) => entry.serverId),
  ];
  if (source.id && carried.includes(source.id)) {
    return `${agent.name} already has this ${nounOf(source.kind)}.`;
  }
  return null;
}

/** Attaches an item to an agent. An existing item is shared, never copied. */
export function attach(project: Project, agentId: string, source: Source, newId: NewId): Project {
  if (attachProblem(project, agentId, source)) return project;
  if (source.kind === 'mcp') return attachServer(project, agentId, source.id, newId);
  let draft = project;
  let id = source.id;
  const isInstruction = source.kind === 'instruction';
  if (!id) {
    const made = isInstruction
      ? createInstruction(project, { type: 'attached' }, newId)
      : createSkill(project, source.kind === 'prompt' ? 'prompt' : 'skill', newId);
    draft = made.project;
    id = made.id;
  } else if (project.instructions.find((item) => item.id === id)?.scope.type === 'repository') {
    // Otherwise the agent would get the same text twice.
    draft = setScope(project, id, { type: 'attached' });
  }
  const list = isInstruction ? 'instructionIds' : 'skillIds';
  return {
    ...draft,
    agents: draft.agents.map((agent) =>
      agent.id === agentId ? { ...agent, [list]: [...agent[list], id] } : agent,
    ),
  };
}

/** Gives an agent every tool of a server. The user can narrow it to some tools. */
function attachServer(project: Project, agentId: string, id: string | undefined, newId: NewId) {
  const has = project.agents.find((agent) => agent.id === agentId)?.mcp ?? [];
  const known =
    id ??
    project.mcpServers.findLast((server) => !has.some((entry) => entry.serverId === server.id))?.id;
  const server = known ? { project, id: known } : createServer(project, newId);
  return {
    ...server.project,
    agents: server.project.agents.map((agent) =>
      agent.id === agentId
        ? { ...agent, mcp: [...agent.mcp, { serverId: server.id, tools: '*' as const }] }
        : agent,
    ),
  };
}

export const detach = (project: Project, agentId: string, itemId: string): Project => ({
  ...project,
  agents: project.agents.map((agent) =>
    agent.id === agentId
      ? {
          ...agent,
          instructionIds: agent.instructionIds.filter((id) => id !== itemId),
          skillIds: agent.skillIds.filter((id) => id !== itemId),
          mcp: agent.mcp.filter((entry) => entry.serverId !== itemId),
        }
      : agent,
  ),
});

/** Start and End always stay, because every workflow needs both. */
export const canRemove = (project: Project, canvasId: string) =>
  !mainFlow(project).nodes.some(
    (node) => node.id === canvasId && (node.type === 'start' || node.type === 'end'),
  );

/** An agent goes with its last step. */
function withoutLostAgents(project: Project, gone: FlowNode[]): Project {
  const agentsIn = (nodes: FlowNode[]) =>
    new Set(nodes.flatMap((node) => (node.type === 'agent' ? [node.agentId] : [])));
  const inUse = agentsIn(project.flows.flatMap((flow) => flow.nodes));
  const lost = agentsIn(gone);
  const agents = project.agents.filter((agent) => !lost.has(agent.id) || inUse.has(agent.id));
  return { ...project, agents };
}

/**
 * Takes steps, instruction cards, groups and lines off the canvas. The steps around a removed step
 * are joined. The steps of a removed group stay. An agent goes with its last step. Instructions and skills stay in the library.
 */
export function remove(project: Project, canvasIds: string[], edgeIds: string[] = []): Project {
  const flow = mainFlow(project);
  const ids = new Set(canvasIds.filter((id) => canRemove(project, id)));
  // A branch stays when its line is removed, because its name and condition belong to the step.
  let edges = flow.edges.flatMap((edge) =>
    !edgeIds.includes(edge.id) ? [edge] : edge.kind === 'next' ? [] : [disconnected(edge)],
  );
  const gone = flow.nodes.filter((node) => ids.has(node.id));
  for (const node of gone) {
    const main = exitsOf({ edges }, node.id).find((edge) => edge.to && !edge.maxAttempts);
    const target = main?.to === node.id ? undefined : main?.to;
    edges = edges
      .filter((edge) => edge.from !== node.id)
      .flatMap((edge) => {
        if (edge.to !== node.id) return [edge];
        if (target && target !== edge.from) return [{ ...edge, to: target }];
        return edge.kind === 'next' ? [] : [disconnected(edge)];
      });
  }
  let draft = withFlow(project, { nodes: flow.nodes.filter((node) => !ids.has(node.id)), edges });
  draft = ungroup(
    draft,
    [...ids].flatMap((id) => groupIdOf(id) ?? []),
  );

  draft = withoutLostAgents(draft, gone);
  for (const id of ids) {
    const instructionId = instructionIdOf(id);
    if (instructionId) draft = setScope(draft, instructionId, { type: 'attached' });
  }
  const positions = Object.fromEntries(
    Object.entries(draft.view.positions).filter(([id]) => !ids.has(id)),
  );
  return { ...draft, view: { ...draft.view, positions } };
}

/** The item of the library that a step uses, if it uses one. */
export function itemOf(node: FlowNode): string | null {
  switch (node.type) {
    case 'agent':
      return node.agentId;
    case 'skill':
      return node.skillId;
    case 'mcp':
      return node.serverId;
    case 'subflow':
      return node.flowId;
    default:
      return null;
  }
}

/** Deletes an item from the project, with every use of it in every workflow. */
export function deleteItem(project: Project, id: string): Project {
  let draft = remove(project, [cardId(id)]);
  for (const flow of project.flows) {
    const uses = flow.nodes.filter((node) => itemOf(node) === id).map((node) => node.id);
    if (uses.length > 0) draft = inFlow(draft, flow.id, (p) => remove(p, uses));
  }
  for (const agent of draft.agents) draft = detach(draft, agent.id, id);
  const gone = draft.flows.find((flow) => flow.id === id)?.nodes ?? [];
  const steps = new Set(gone.map((node) => node.id));
  draft = {
    ...draft,
    flows: draft.flows.filter((item) => item.id !== id),
    agents: draft.agents.filter((item) => item.id !== id),
    instructions: draft.instructions.filter((item) => item.id !== id),
    skills: draft.skills.filter((item) => item.id !== id),
    mcpServers: draft.mcpServers.filter((item) => item.id !== id),
    view: {
      ...draft.view,
      positions: Object.fromEntries(
        Object.entries(draft.view.positions).filter(([step]) => !steps.has(step)),
      ),
    },
  };
  return withoutLostAgents(draft, gone);
}

/** Follows the name only while the user has not chosen a file name of their own. */
function renamed(
  project: Project,
  list: ListName,
  item: { slug: string },
  oldName: string,
  name: string,
  fallback: string,
) {
  const automatic = slugify(oldName) || fallback;
  if (item.slug.replace(/-\d+$/, '') !== automatic.replace(/-\d+$/, '')) return item.slug;
  const others = slugsOf[list](project).filter((slug) => slug !== item.slug);
  return unique(slugify(name) || fallback, others, '-');
}

/** Renames an agent, instruction, skill, workflow or prompt step. An empty name is ignored. */
export function rename(project: Project, id: string, text: string): Project {
  const name = text.replace(/[\r\n]+/g, ' ');
  if (!name.trim()) return project;
  return {
    ...project,
    flows: project.flows.map((flow) => ({
      ...flow,
      ...(flow.id === id && {
        name,
        slug: renamed(project, 'skills', flow, flow.name, name, 'workflow'),
      }),
      nodes: flow.nodes.map((node) =>
        node.id === id && node.type === 'prompt' ? { ...node, title: name } : node,
      ),
    })),
    agents: project.agents.map((item) =>
      item.id === id
        ? { ...item, name, slug: renamed(project, 'agents', item, item.name, name, 'agent') }
        : item,
    ),
    instructions: project.instructions.map((item) =>
      item.id === id
        ? {
            ...item,
            title: name,
            slug: renamed(project, 'instructions', item, item.title, name, 'instruction'),
          }
        : item,
    ),
    skills: project.skills.map((item) =>
      item.id === id
        ? {
            ...item,
            title: name,
            slug: renamed(project, 'skills', item, item.title, name, item.kind),
          }
        : item,
    ),
  };
}

/** The main workflow keeps the name of the project until it gets its own. */
export function renameProject(project: Project, text: string): Project {
  const name = text.replace(/[\r\n]+/g, ' ');
  if (!name.trim()) return project;
  return {
    ...project,
    name,
    flows: project.flows.map((flow, i) =>
      i === 0 && flow.name === project.name
        ? { ...flow, name, slug: renamed(project, 'skills', flow, flow.name, name, 'workflow') }
        : flow,
    ),
  };
}
