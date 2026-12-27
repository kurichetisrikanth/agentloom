import { placeholders } from '@/core/compile/markdown';
import { instructionIdOf, mainFlow } from '@/core/edit/flow';
import { groupIdOf, membersOf } from '@/core/edit/groups';
import type { Project } from '@/core/model/project';
import { type ItemKind, items } from '../items';

export type Attached = { kind: ItemKind; label: string; id: string };
export type Described = {
  kind: ItemKind | 'start' | 'end' | 'group';
  title: string;
  /** The library item behind a step. Prompt steps have none. */
  itemId?: string;
  preview: string;
  attached: Attached[];
};

export const countSteps = (n: number) => `${n} step${n === 1 ? '' : 's'}`;
const firstLine = (text: string) => text.trim().split('\n')[0] ?? '';

export function attachedTo(project: Project, agentId: string): Attached[] {
  const agent = project.agents.find((item) => item.id === agentId);
  if (!agent) return [];
  return [
    ...agent.instructionIds.flatMap((id) => {
      const item = project.instructions.find((entry) => entry.id === id);
      return item ? [{ kind: 'instruction' as const, label: item.title, id }] : [];
    }),
    ...agent.skillIds.flatMap((id) => {
      const item = project.skills.find((entry) => entry.id === id);
      return item ? [{ kind: item.kind, label: item.title, id }] : [];
    }),
    ...agent.mcp.flatMap(({ serverId }) => {
      const item = project.mcpServers.find((entry) => entry.id === serverId);
      return item ? [{ kind: 'mcp' as const, label: item.name, id: serverId }] : [];
    }),
  ];
}

/** What a step or card on the canvas shows. Null if it does not exist. */
export function describeItem(project: Project, canvasId: string): Described | null {
  const instructionId = instructionIdOf(canvasId);
  if (instructionId) {
    const item = project.instructions.find((entry) => entry.id === instructionId);
    if (!item) return null;
    const preview = item.scope.type === 'files' ? item.scope.applyTo : 'Whole project';
    return { kind: 'instruction', title: item.title, itemId: item.id, preview, attached: [] };
  }
  const groupId = groupIdOf(canvasId);
  if (groupId) {
    const flow = mainFlow(project);
    const group = flow.groups.find((entry) => entry.id === groupId);
    if (!group) return null;
    const preview = countSteps(membersOf(flow, groupId).length);
    return { kind: 'group', title: group.title, preview, attached: [] };
  }
  const node = mainFlow(project).nodes.find((entry) => entry.id === canvasId);
  if (!node) return null;
  const about = (
    kind: Described['kind'],
    title: string,
    preview = '',
    itemId?: string,
  ): Described => ({ kind, title, preview, attached: [], ...(itemId && { itemId }) });
  switch (node.type) {
    case 'start':
      return about('start', 'Start');
    case 'end':
      return about('end', 'End');
    case 'agent': {
      const agent = project.agents.find((item) => item.id === node.agentId);
      if (!agent) return null;
      const text = firstLine(agent.description);
      return {
        ...about('agent', agent.name, text, agent.id),
        attached: attachedTo(project, agent.id),
      };
    }
    case 'prompt':
      return about('prompt', node.title, firstLine(node.text));
    case 'skill': {
      const skill = project.skills.find((item) => item.id === node.skillId);
      return skill ? about(skill.kind, skill.title, firstLine(skill.description), skill.id) : null;
    }
    case 'mcp': {
      const server = project.mcpServers.find((item) => item.id === node.serverId);
      const named = (text = '') => (placeholders(text).length > 0 ? '' : text);
      const preview = named(node.tool) || 'Name the tool in the inspector';
      return about('mcp', named(server?.name) || 'MCP tool', preview);
    }
    case 'gate':
      return about('gate', node.title);
    case 'subflow': {
      const flow = project.flows.find((item) => item.id === node.flowId);
      const count = flow?.nodes.filter(({ type }) => type !== 'start' && type !== 'end').length;
      return about('subflow', flow?.name ?? '', countSteps(count ?? 0), node.flowId);
    }
    default:
      return about(node.type, node.question);
  }
}

export const labelOf = (kind: Described['kind']) =>
  kind === 'start'
    ? 'Start'
    : kind === 'end'
      ? 'End'
      : kind === 'group'
        ? 'Group'
        : items[kind].label;

/** The item type behind something on the canvas. Start, End and groups have none. */
export const itemKindOf = (kind: Described['kind']): ItemKind | null =>
  kind === 'start' || kind === 'end' || kind === 'group' ? null : kind;

/** "Agent Planner, 2 attached", for screen readers and lists. */
export function spokenName({ kind, title, attached, preview }: Described) {
  const name = kind === 'start' || kind === 'end' ? title : `${labelOf(kind)} ${title}`;
  if (kind === 'group' || kind === 'subflow') return `${name}, ${preview}`;
  return attached.length > 0 ? `${name}, ${attached.length} attached` : name;
}

/** "2 instructions, 1 skill" */
export function countOf(attached: Attached[]) {
  const names = { instruction: 'instruction', prompt: 'prompt', skill: 'skill', mcp: 'MCP server' };
  return Object.entries(names)
    .flatMap(([kind, name]) => {
      const n = attached.filter((item) => item.kind === kind).length;
      return n > 0 ? [`${n} ${name}${n > 1 ? 's' : ''}`] : [];
    })
    .join(', ');
}
