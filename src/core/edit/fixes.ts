import { planWorkflow } from '../compile/plan.ts';
import { endlessLines, exitsOf, hasOneNext, runningOrder } from '../model/graph.ts';
import type { Flow, FlowNode, Project } from '../model/project.ts';
import type { FixName } from '../problems.ts';
import { missingTools } from '../targets/copilot-harness/agents.ts';
import { dropExtra, setMode, setStrength, setTarget, setTool, update } from './fields.ts';
import { inFlow, mainFlow, type NewId, withFlow } from './flow.ts';
import { deleteItem, detach, freeSlug, remove } from './items.ts';
import { unique } from './names.ts';

/** What the button of each fix says. */
export const fixLabels: Record<FixName, string> = {
  'file-name': 'Use a valid name',
  'connect-end': 'Connect to End',
  'limit-loops': 'Limit to 3 attempts',
  'split-agent': 'Duplicate the agent',
  'safe-tools': 'Turn off those tools',
  guided: 'Switch to Guided',
  'ask-gate': 'Make it an Ask gate',
  'delete-item': 'Delete it',
  'delete-step': 'Delete the step',
  'default-model': 'Use the model selected in chat',
  'text-handoff': 'Use text instead',
  'enable-tools': 'Enable the tool',
};

const flowOf = (project: Project, stepId: string) =>
  project.flows.find((flow) => flow.nodes.some((node) => node.id === stepId));

/** Applies an edit to the workflow that has the step. */
function atStep(project: Project, stepId: string, change: (p: Project) => Project): Project {
  const flow = flowOf(project, stepId);
  return flow ? inFlow(project, flow.id, change) : project;
}

/** Makes the name valid, and different from every other name. */
function fixFileName(project: Project, id: string): Project {
  const same = (a: { slug: string }, b: { slug: string }) =>
    a.slug.toLowerCase() === b.slug.toLowerCase();
  const commands = [...project.skills, ...project.flows];
  for (const list of ['skills', 'flows', 'agents', 'instructions'] as const) {
    const item = project[list].find((entry) => entry.id === id);
    if (!item) continue;
    const isCommand = list === 'skills' || list === 'flows';
    const others: { slug: string }[] = isCommand ? commands : project[list];
    const isTaken = others.some((other) => other !== item && same(other, item));
    const isValid = !isCommand || /^[a-z0-9-]{1,64}$/.test(item.slug);
    // The ID may also belong to an item of another list whose name is fine.
    if (isValid && !isTaken) continue;
    const names = isCommand ? 'skills' : list;
    const fallback = { skills: 'skill', flows: 'workflow', agents: 'agent', instructions: 'rules' };
    // Without the item itself, so that it does not count as taken.
    const rest = { ...project, [list]: project[list].filter((entry) => entry !== item) };
    return update(
      project,
      { list, id },
      { slug: freeSlug(rest, names, item.slug, fallback[list]) },
    );
  }
  return project;
}

function connectToEnd(project: Project, id: string, newId: NewId): Project {
  const flow = mainFlow(project);
  const node = flow.nodes.find((item) => item.id === id);
  const end = flow.nodes.find((item) => item.type === 'end')?.id;
  if (!node || !end) return project;
  const exits = exitsOf(flow, id);
  if (hasOneNext(node) && exits.length === 0) {
    return withFlow(project, {
      edges: [...flow.edges, { id: newId(), from: id, to: end, kind: 'next' }],
    });
  }
  return withFlow(project, {
    edges: flow.edges.map((edge) => (edge.from === id && !edge.to ? { ...edge, to: end } : edge)),
  });
}

/** Puts a limit on branches until every loop has one. Branches that go back come first. */
export function limitLoops(flow: Flow, limit = 3): Flow['edges'] {
  const order = new Map(runningOrder(flow).map((node, i) => [node.id, i]));
  const place = (id = '') => order.get(id) ?? 0;
  let { edges } = flow;
  for (;;) {
    const branches = endlessLines(edges).filter(
      ({ kind }) => kind === 'branch' || kind === 'rejected',
    );
    const line = branches.find((edge) => place(edge.to) <= place(edge.from)) ?? branches.at(-1);
    if (!line) return edges;
    edges = edges.map((edge) => (edge === line ? { ...edge, maxAttempts: limit } : edge));
  }
}

/** Gives every step after the first its own copy of the agent. The copies share what is attached. */
function splitAgent(project: Project, id: string, newId: NewId): Project {
  const agent = project.agents.find((item) => item.id === id);
  if (!agent) return project;
  let draft = project;
  let isFirst = true;
  const copyFor = (node: FlowNode): FlowNode => {
    if (node.type !== 'agent' || node.agentId !== id) return node;
    if (isFirst) {
      isFirst = false;
      return node;
    }
    const names = draft.agents.map((item) => item.name);
    const copy = {
      ...agent,
      id: newId(),
      name: unique(agent.name, names, ' '),
      slug: freeSlug(draft, 'agents', agent.slug, 'agent'),
    };
    draft = { ...draft, agents: [...draft.agents, copy] };
    return { ...node, agentId: copy.id };
  };
  const flows = project.flows.map((flow) => {
    // In the order the steps run, so the first one keeps the agent.
    const copies = new Map(runningOrder(flow).map((node) => [node.id, copyFor(node)]));
    return { ...flow, nodes: flow.nodes.map((node) => copies.get(node.id) ?? node) };
  });
  return { ...draft, flows };
}

function safeTools(project: Project, id: string): Project {
  let draft = project;
  for (const tool of ['edit', 'execute', 'agent'] as const) draft = setTool(draft, id, tool, false);
  const servers = draft.agents.find((agent) => agent.id === id)?.mcp ?? [];
  for (const { serverId } of servers) draft = detach(draft, id, serverId);
  return dropExtra(
    update(draft, { list: 'agents', id }, { otherTools: undefined }),
    { list: 'agents', id },
    'mcp-servers',
  );
}

function enableTools(project: Project, id: string): Project {
  let draft = project;
  for (const { agent, server, tool } of missingTools(planWorkflow(project))) {
    if (agent.id !== id) continue;
    const mcp = draft.agents.find((item) => item.id === id)?.mcp ?? [];
    const old = mcp.find((entry) => entry.serverId === server.id);
    const tools = [...new Set([...(Array.isArray(old?.tools) ? old.tools : []), tool])];
    draft = update(
      draft,
      { list: 'agents', id },
      { mcp: [...mcp.filter((entry) => entry !== old), { serverId: server.id, tools }] },
    );
  }
  return draft;
}

/** Applies one fix to the item or step that a problem is about. */
export function applyFix(project: Project, name: FixName, id: string, newId: NewId): Project {
  switch (name) {
    case 'file-name':
      return fixFileName(project, id);
    case 'connect-end':
      return atStep(project, id, (p) => connectToEnd(p, id, newId));
    case 'limit-loops':
      return atStep(project, id, (p) => withFlow(p, { edges: limitLoops(mainFlow(p)) }));
    case 'split-agent':
      return splitAgent(project, id, newId);
    case 'safe-tools':
      return safeTools(project, id);
    case 'guided':
      return setMode(project, 'guided');
    case 'ask-gate':
      return atStep(project, id, (p) => setStrength(p, id, 'ask'));
    case 'delete-item':
      return deleteItem(project, id);
    case 'delete-step':
      return atStep(project, id, (p) => remove(p, [id]));
    case 'default-model':
      return update(project, { list: 'agents', id }, { model: undefined });
    case 'text-handoff':
      return setTarget(project, { handoff: 'manual' });
    case 'enable-tools':
      return enableTools(project, id);
  }
}
