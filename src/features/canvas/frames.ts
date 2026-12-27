import type { Node } from '@xyflow/react';
import { widthOf } from '@/core/edit/flow';
import { groupCardId, groupIdOf } from '@/core/edit/groups';
import type { Flow } from '@/core/model/project';

/** Below every line and step, also when the frame is selected and moves up by 1000. */
export const frameLayer = -2000;
const PAD = 24;

const openGroups = (flow: Flow) => flow.groups.filter((group) => !group.collapsed);

/** Puts the frame of every open group around its steps, from the sizes on the screen. */
export function fitFrames(nodes: Node[], flow: Flow): Node[] {
  const groups = openGroups(flow);
  if (groups.length === 0) return nodes;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const frames = new Map<string, Node>();
  for (const group of groups) {
    const frame = byId.get(groupCardId(group.id));
    const boxes = flow.nodes.flatMap((step) => {
      const node = step.groupId === group.id ? byId.get(step.id) : undefined;
      if (!node) return [];
      const { width = widthOf(step.type), height = 100 } = node.measured ?? {};
      const { x, y } = node.position;
      // Positions are the middle of the left side.
      return [{ left: x, right: x + width, top: y - height / 2, bottom: y + height / 2 }];
    });
    if (!frame || boxes.length === 0) continue;
    const left = Math.min(...boxes.map((box) => box.left)) - PAD;
    const right = Math.max(...boxes.map((box) => box.right)) + PAD;
    const top = Math.min(...boxes.map((box) => box.top)) - PAD;
    const bottom = Math.max(...boxes.map((box) => box.bottom)) + PAD;
    const position = { x: left, y: (top + bottom) / 2 };
    const [width, height] = [right - left, bottom - top];
    const isSame =
      frame.position.x === position.x &&
      frame.position.y === position.y &&
      frame.width === width &&
      frame.height === height;
    if (!isSame) frames.set(frame.id, { ...frame, position, width, height });
  }
  return frames.size > 0 ? nodes.map((node) => frames.get(node.id) ?? node) : nodes;
}

/** While a frame is dragged, its steps move along. Steps that are dragged too are already moved. */
export function moveSteps(before: Node[], after: Node[], flow: Flow): Node[] {
  if (openGroups(flow).length === 0) return after;
  const old = new Map(before.map((node) => [node.id, node.position]));
  const by = new Map<string, { x: number; y: number }>();
  for (const { id, position } of after) {
    const from = old.get(id);
    const groupId = groupIdOf(id);
    if (!groupId || !from || (from.x === position.x && from.y === position.y)) continue;
    by.set(groupId, { x: position.x - from.x, y: position.y - from.y });
  }
  if (by.size === 0) return after;
  const groupOf = new Map(flow.nodes.map((step) => [step.id, step.groupId]));
  return after.map((node) => {
    const shift = by.get(groupOf.get(node.id) ?? '');
    const from = old.get(node.id);
    if (!shift || from?.x !== node.position.x || from.y !== node.position.y) return node;
    return { ...node, position: { x: from.x + shift.x, y: from.y + shift.y } };
  });
}
