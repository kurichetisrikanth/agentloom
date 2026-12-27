import { instructionIdOf, mainFlow } from '@/core/edit/flow';
import { groupIdOf, membersOf } from '@/core/edit/groups';
import { itemOf } from '@/core/edit/items';
import type { FlowNode, Project } from '@/core/model/project';
import type { Problem } from '@/core/problems';

/** A step, the item it uses, and everything that is attached to that item. */
function idsOf(project: Project, node: FlowNode): string[] {
  const itemId = itemOf(node);
  const ids = itemId ? [node.id, itemId] : [node.id];
  if (node.type === 'agent') {
    const agent = project.agents.find((item) => item.id === itemId);
    if (!agent) return ids;
    const servers = agent.mcp.map((entry) => entry.serverId);
    return [...ids, ...agent.instructionIds, ...agent.skillIds, ...servers];
  }
  if (node.type === 'subflow') {
    const inside = project.flows.find((flow) => flow.id === itemId)?.nodes ?? [];
    // A sub-flow inside a sub-flow is a problem of its own, so one level is enough.
    return [...ids, ...inside.flatMap((n) => (n.type === 'subflow' ? n.id : idsOf(project, n)))];
  }
  return ids;
}

/** Everything on the canvas that a step, card or collapsed group stands for. */
function idsBehind(project: Project, canvasId: string): string[] {
  const instructionId = instructionIdOf(canvasId);
  if (instructionId) return [instructionId];
  const flow = mainFlow(project);
  const groupId = groupIdOf(canvasId);
  if (groupId) {
    // The steps of an open group show their own problems.
    const isCollapsed = flow.groups.some((group) => group.id === groupId && group.collapsed);
    return isCollapsed ? membersOf(flow, groupId).flatMap((node) => idsOf(project, node)) : [];
  }
  const node = flow.nodes.find((item) => item.id === canvasId);
  if (!node) return [];
  // Start stands for the workflow itself.
  return node.type === 'start' ? [node.id, flow.id] : idsOf(project, node);
}

/** The errors and warnings of something on the canvas. Hints are only in the list. */
export function problemsAt(project: Project, canvasId: string, problems: Problem[]) {
  if (problems.length === 0) return [];
  const ids = new Set(idsBehind(project, canvasId));
  return problems.filter(
    ({ level, itemId }) => level !== 'info' && itemId !== undefined && ids.has(itemId),
  );
}

const count = (n: number, word: string) => (n > 0 ? [`${n} ${word}${n === 1 ? '' : 's'}`] : []);

/** "1 problem, 2 warnings", or nothing. */
export function summaryOf(problems: Problem[]) {
  const of = (level: Problem['level']) => problems.filter((item) => item.level === level).length;
  return [...count(of('error'), 'problem'), ...count(of('warning'), 'warning')].join(', ');
}
