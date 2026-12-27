import type {
  Agent,
  BuiltInTool,
  Flow,
  FlowNode,
  Instruction,
  McpServer,
  Project,
  Skill,
} from '../model/project.ts';
import { mainFlow, type NewId, withFlow } from './flow.ts';
import { detach, type Edited, freeSlug, rename, setScope } from './items.ts';
import { unique } from './names.ts';

type Lists = {
  agents: Agent;
  instructions: Instruction;
  skills: Skill;
  mcpServers: McpServer;
  flows: Flow;
  /** Steps of the main workflow. */
  steps: FlowNode;
};
/** One item of the project. IDs are unique only within a list, so both parts are needed. */
export type At<L extends keyof Lists = keyof Lists> = { list: L; id: string };

const listOf = (project: Project, list: keyof Lists): { id: string }[] =>
  list === 'steps' ? mainFlow(project).nodes : project[list];

export const find = <L extends keyof Lists>(project: Project, at: At<L>) =>
  listOf(project, at.list).find((item) => item.id === at.id) as Lists[L] | undefined;

/** The text of a field, or nothing if it is not set. */
export function readField(project: Project, at: At, field: string): string {
  const value = (find(project, at) as Record<string, unknown> | undefined)?.[field];
  return typeof value === 'string' ? value : '';
}

/** Changes some fields of one item. A field set to undefined is removed. */
export function update<L extends keyof Lists>(
  project: Project,
  { list, id }: At<L>,
  change: { [K in keyof Lists[L]]?: Lists[L][K] | undefined },
): Project {
  const items = listOf(project, list).map((item) =>
    item.id === id
      ? Object.fromEntries(
          Object.entries({ ...item, ...change }).filter(([, value]) => value !== undefined),
        )
      : item,
  );
  if (list === 'steps') return withFlow(project, { nodes: items as FlowNode[] });
  return { ...project, [list]: items };
}

type WithExtra = At<'agents' | 'instructions' | 'skills' | 'mcpServers'>;

/** Removes one field that was kept from an imported file. */
export function dropExtra(project: Project, at: WithExtra, name: string): Project {
  const extra = find(project, at)?.extra;
  if (!extra || !(name in extra)) return project;
  const { [name]: _, ...rest } = extra;
  return update(project, at, { extra: Object.keys(rest).length > 0 ? rest : undefined });
}

const optional = new Set([
  'model',
  'outputFormat',
  'boundaries',
  'argumentHint',
  'intro',
  'expect',
  'sendMessage',
  'closing',
]);

/** Every other field is a single line. */
const multiline = new Set([
  'description',
  'role',
  'boundaries',
  'outputFormat',
  'body',
  'intro',
  'task',
  'text',
]);

/** Changes the text of a field. An empty optional field is left out of the document. */
export function setField(project: Project, at: At, field: string, input: string): Project {
  const text = multiline.has(field) ? input : input.replace(/[\r\n]+/g, ' ');
  const item = find(project, at);
  if (!item || readField(project, at, field) === text) return project;
  const type = 'type' in item ? item.type : null;
  if (type === 'start' || type === 'end') return project;
  const isName =
    at.list === 'steps'
      ? field === 'title' && type === 'prompt'
      : at.list !== 'mcpServers' && (field === 'name' || field === 'title');
  if (isName) return rename(project, at.id, text);
  const needsText = field === 'question' || (type === 'gate' && field === 'title');
  if (needsText && !text.trim()) return project;
  const canBeEmpty =
    optional.has(field) ||
    (type === 'agent' && field === 'title') ||
    (type === 'skill' && field === 'task');
  return update(project, at, { [field]: text || (canBeEmpty ? undefined : '') });
}

export const setTool = (
  project: Project,
  agentId: string,
  tool: BuiltInTool,
  on: boolean,
): Project => {
  const agent = project.agents.find((item) => item.id === agentId);
  if (!agent || agent.tools.includes(tool) === on) return project;
  const tools = on ? [...agent.tools, tool] : agent.tools.filter((name) => name !== tool);
  return update(project, { list: 'agents', id: agentId }, { tools });
};

/** Which tools of an MCP server an agent may use. */
export function setServerTools(
  project: Project,
  agentId: string,
  serverId: string,
  tools: '*' | string[],
): Project {
  const agent = project.agents.find((item) => item.id === agentId);
  if (!agent) return project;
  const mcp = agent.mcp.map((entry) => (entry.serverId === serverId ? { ...entry, tools } : entry));
  return update(project, { list: 'agents', id: agentId }, { mcp });
}

/** Moves an attached instruction, prompt or skill one place up. The order is the order in the file. */
export function moveUp(project: Project, agentId: string, itemId: string): Project {
  const agent = project.agents.find((item) => item.id === agentId);
  if (!agent) return project;
  const list = agent.instructionIds.includes(itemId) ? 'instructionIds' : 'skillIds';
  const ids = [...agent[list]];
  const i = ids.indexOf(itemId);
  if (i < 1) return project;
  ids.splice(i - 1, 2, itemId, ids[i - 1] ?? '');
  return update(project, { list: 'agents', id: agentId }, { [list]: ids });
}

/**
 * Changes where an instruction applies. One for the whole project is detached from its agents,
 * because they would get the same text twice.
 */
export function changeScope(project: Project, id: string, scope: Instruction['scope']): Project {
  let draft = setScope(project, id, scope);
  if (scope.type === 'repository') {
    for (const agent of draft.agents) {
      if (agent.instructionIds.includes(id)) draft = detach(draft, agent.id, id);
    }
  }
  return draft;
}

/** Turns the text of a prompt step into a `/name` command, and uses the command in the step. */
export function savePrompt(project: Project, stepId: string, newId: NewId): Edited {
  const node = mainFlow(project).nodes.find((item) => item.id === stepId);
  if (node?.type !== 'prompt') return { project, id: stepId };
  const titles = project.skills.map((item) => item.title);
  const title = unique(node.title, titles, ' ');
  const skill: Skill = {
    id: newId(),
    slug: freeSlug(project, 'skills', title, 'prompt'),
    title,
    kind: 'prompt',
    description: '',
    body: node.text,
    ...(node.expect && { expect: node.expect }),
  };
  const step: FlowNode = {
    id: node.id,
    ...(node.groupId && { groupId: node.groupId }),
    type: 'skill',
    skillId: skill.id,
    ...(node.expect && { expect: node.expect }),
  };
  const draft = { ...project, skills: [...project.skills, skill] };
  return {
    project: withFlow(draft, {
      nodes: mainFlow(project).nodes.map((item) => (item === node ? step : item)),
    }),
    id: skill.id,
  };
}

export const setTarget = (
  project: Project,
  change: Partial<Omit<Project['target'], 'profile'>>,
): Project => ({ ...project, target: { ...project.target, ...change } });

export const setMode = (project: Project, mode: Flow['mode']): Project =>
  update(project, { list: 'flows', id: mainFlow(project).id }, { mode });

type Strength = Extract<FlowNode, { type: 'gate' }>['strength'];

/** Whether any gate of the main workflow is Strict. */
export const hasStrictGate = (project: Project) =>
  mainFlow(project).nodes.some((node) => node.type === 'gate' && node.strength === 'strict');

/** Changes one gate. A Strict gate needs a Guided workflow, so `guided` can switch both at once. */
export function setStrength(
  project: Project,
  stepId: string,
  strength: Strength,
  guided = false,
): Project {
  const next = update(project, { list: 'steps', id: stepId }, { strength } as Partial<FlowNode>);
  return guided ? setMode(next, 'guided') : next;
}

/** Makes every Strict gate an Ask gate, for a workflow that is not Guided. */
export const askAtEveryGate = (project: Project): Project =>
  withFlow(project, {
    nodes: mainFlow(project).nodes.map((node) =>
      node.type === 'gate' ? { ...node, strength: 'ask' } : node,
    ),
  });
