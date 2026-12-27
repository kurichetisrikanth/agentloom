import type { Flow, FlowNode, Project } from '../model/project.ts';
import { mainFlow, type NewId, positionsOf, withFlow, withPositions, type XY } from './flow.ts';
import { unique } from './names.ts';

/** Groups are not steps, so on the canvas their IDs must not clash with step IDs. */
export const groupCardId = (groupId: string) => `group:${groupId}`;
export const groupIdOf = (canvasId: string) =>
  canvasId.startsWith('group:') ? canvasId.slice(6) : null;

export const membersOf = (flow: Flow, groupId: string) =>
  flow.nodes.filter((node) => node.groupId === groupId);

/** The collapsed group that hides a step. */
const folded = (flow: Flow, node: FlowNode | undefined) =>
  flow.groups.find((group) => group.collapsed && group.id === node?.groupId);
export const isHidden = (flow: Flow, node: FlowNode) => folded(flow, node) !== undefined;

/** What stands for a step on the canvas: the step, or the collapsed group it is in. */
export function shownAs(flow: Flow, stepId: string) {
  const group = folded(
    flow,
    flow.nodes.find((node) => node.id === stepId),
  );
  return group ? groupCardId(group.id) : stepId;
}

/** Leaves out groups without steps. */
const tidied = (project: Project): Project => {
  const flow = mainFlow(project);
  const groups = flow.groups.filter((group) => membersOf(flow, group.id).length > 0);
  return groups.length === flow.groups.length ? project : withFlow(project, { groups });
};

const canJoin = (node: FlowNode) => node.type !== 'start' && node.type !== 'end';

/** The steps of a selection that can be in a group. A selected group stands for its steps. */
export const groupable = (project: Project, canvasIds: string[]) =>
  mainFlow(project).nodes.filter(
    (node) =>
      canJoin(node) &&
      (canvasIds.includes(node.id) ||
        (node.groupId !== undefined && canvasIds.includes(groupCardId(node.groupId)))),
  );

/**
 * Puts the selected steps in one group. If a group is selected too, they join it. A step can be in
 * one group only, so it leaves the group it was in.
 */
export function group(project: Project, canvasIds: string[], newId: NewId) {
  const flow = mainFlow(project);
  const chosen = new Set(groupable(project, canvasIds));
  if (chosen.size === 0) return { project, id: '' };
  const old = flow.groups.find((item) => canvasIds.includes(groupCardId(item.id)));
  const titles = flow.groups.map((item) => item.title);
  const made = old ?? { id: newId(), title: unique('Group', titles, ' '), collapsed: false };
  const nodes = flow.nodes.map((node) => (chosen.has(node) ? { ...node, groupId: made.id } : node));
  const groups = old ? flow.groups : [...flow.groups, made];
  return { project: tidied(withFlow(project, { nodes, groups })), id: groupCardId(made.id) };
}

/** Takes groups away, and any group that has no steps left. The steps stay where they are. */
export function ungroup(project: Project, groupIds: string[]): Project {
  const flow = mainFlow(project);
  if (!flow.nodes.some((node) => groupIds.includes(node.groupId ?? ''))) return tidied(project);
  const nodes = flow.nodes.map((node) => {
    if (!node.groupId || !groupIds.includes(node.groupId)) return node;
    const { groupId: _, ...rest } = node;
    return rest as FlowNode;
  });
  return tidied(withFlow(project, { nodes }));
}

export function changeGroup(
  project: Project,
  groupId: string,
  change: { title?: string; collapsed?: boolean },
): Project {
  const flow = mainFlow(project);
  const old = flow.groups.find((item) => item.id === groupId);
  const title = change.title?.replace(/[\r\n]+/g, ' ') ?? old?.title ?? '';
  const collapsed = change.collapsed ?? old?.collapsed ?? false;
  if (!old || !title.trim() || (title === old.title && collapsed === old.collapsed)) return project;
  return withFlow(project, {
    groups: flow.groups.map((item) => (item === old ? { ...old, title, collapsed } : item)),
  });
}

/** Where the card of a collapsed group is: at the left of its steps, halfway down. */
export function groupPlace(project: Project, groupId: string): XY {
  const places = positionsOf(project);
  const inside = membersOf(mainFlow(project), groupId).flatMap((node) => places[node.id] ?? []);
  if (inside.length === 0) return { x: 0, y: 0 };
  const ys = inside.map(({ y }) => y);
  return {
    x: Math.min(...inside.map(({ x }) => x)),
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

/** Moves things on the canvas. A group takes its steps along. */
export function move(project: Project, moved: Record<string, XY>): Project {
  const places = positionsOf(project);
  const result: Record<string, XY> = {};
  for (const [id, to] of Object.entries(moved)) {
    const groupId = groupIdOf(id);
    if (!groupId) {
      result[id] = to;
      continue;
    }
    const from = groupPlace(project, groupId);
    for (const { id: step } of membersOf(mainFlow(project), groupId)) {
      const place = places[step];
      if (!place || moved[step]) continue;
      result[step] = { x: place.x + to.x - from.x, y: place.y + to.y - from.y };
    }
  }
  return withPositions(project, result);
}
