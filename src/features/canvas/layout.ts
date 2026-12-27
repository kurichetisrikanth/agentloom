import type { ElkNode } from 'elkjs';
import { GAP, instructionIdOf, mainFlow, startOf, widthOf, type XY } from '@/core/edit/flow';
import { groupCardId, membersOf } from '@/core/edit/groups';
import { runningOrder } from '@/core/model/graph';
import type { FlowNode, Project } from '@/core/model/project';
import { canvasIds } from '@/state/canvas';

export type Sizes = Map<string, { width: number; height: number; exits?: Record<string, number> }>;

/** New positions for everything on the canvas: steps from left to right, cards in a row below. */
export async function tidy(project: Project, sizes: Sizes): Promise<Record<string, XY>> {
  // Large, and only needed here.
  const { default: Elk } = await import('elkjs/lib/elk.bundled.js');
  const flow = mainFlow(project);
  const size = (id: string) => sizes.get(id) ?? { width: 240, height: 100, exits: {} };
  const rank = new Map(runningOrder(flow).map((node, i) => [node.id, i]));
  const options = {
    'elk.algorithm': 'layered',
    'elk.direction': 'RIGHT',
    'elk.spacing.nodeNode': '60',
    'elk.layered.spacing.nodeNodeBetweenLayers': String(GAP),
    'elk.spacing.componentComponent': '100',
    'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  };
  const box = (node: FlowNode): ElkNode => {
    // Steps in a collapsed group are not on the screen, so they have no size.
    const {
      width,
      height,
      exits = {},
    } = sizes.get(node.id) ?? {
      width: widthOf(node.type),
      height: 100,
    };
    return {
      id: node.id,
      width,
      height,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      // Lines meet the middle of each side, so a simple chain comes out straight.
      ports: [
        { id: `${node.id}:in`, x: 0, y: height / 2, width: 0, height: 0 },
        { id: `${node.id}:out`, x: width, y: height / 2, width: 0, height: 0 },
        // Every branch leaves from its own row.
        ...Object.entries(exits).map(([id, y]) => ({ id, x: width, y, width: 0, height: 0 })),
      ],
    };
  };
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      ...options,
      // Not supported inside a group, only for the whole layout.
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      ...(flow.groups.length > 0 && { 'elk.hierarchyHandling': 'INCLUDE_CHILDREN' }),
    },
    // Each group is laid out as a box of its own, so no other step ends up inside it.
    children: [
      ...flow.nodes.filter((node) => !node.groupId).map(box),
      ...flow.groups.map((group) => ({
        id: groupCardId(group.id),
        layoutOptions: { ...options, 'elk.padding': '[top=52,left=28,bottom=28,right=28]' },
        children: membersOf(flow, group.id).map(box),
      })),
    ],
    // A line that goes back must not pull a step in front of the steps before it.
    edges: flow.edges.flatMap(({ id, from, to }) =>
      to && !((rank.get(to) ?? Infinity) <= (rank.get(from) ?? 0))
        ? [
            {
              id: `line:${id}`,
              sources: [size(from).exits?.[id] === undefined ? `${from}:out` : id],
              targets: [`${to}:in`],
            },
          ]
        : [],
    ),
  };
  const laid = await new Elk().layout(graph);
  // Steps in a group are placed from the corner of the group.
  const children = (laid.children ?? []).flatMap((node) =>
    node.children
      ? node.children.map((step) => ({
          ...step,
          x: (node.x ?? 0) + (step.x ?? 0),
          y: (node.y ?? 0) + (step.y ?? 0),
        }))
      : [node],
  );
  // Saved positions are the middle of the left side. ELK gives the top left corner.
  const start = startOf(project);
  const origin = children.find((node) => node.id === start) ?? { x: 0, y: 0, height: 0 };
  const zeroX = origin.x ?? 0;
  const zeroY = (origin.y ?? 0) + (origin.height ?? 0) / 2;
  const result: Record<string, XY> = {};
  let bottom = 0;
  for (const { id, x = 0, y = 0, height = 0 } of children) {
    result[id] = { x: Math.round(x - zeroX), y: Math.round(y + height / 2 - zeroY) };
    bottom = Math.max(bottom, y + height - zeroY);
  }
  let x = 0;
  for (const id of canvasIds(project).filter(instructionIdOf)) {
    const { width, height } = size(id);
    result[id] = { x, y: Math.round(bottom + 80 + height / 2) };
    x += width + 40;
  }
  return result;
}
