import { type LinkedFile, sameItem, sourceOf } from '@/core/compile/linked';
import type { At } from '@/core/edit/fields';
import { instructionIdOf, mainFlow } from '@/core/edit/flow';
import { itemOf } from '@/core/edit/items';
import type { Project } from '@/core/model/project';
import { listFor } from '../items';

export type Region = { line: number; text: string; at: At | undefined };

/** Splits a file into runs of lines that come from the same item. */
export function regionsOf(file: LinkedFile): Region[] {
  const regions: Region[] = [];
  file.content
    .replace(/\n$/, '')
    .split('\n')
    .forEach((text, line) => {
      const last = regions.at(-1);
      const at = sourceOf(file, line);
      // An empty line belongs to the text above it.
      if (last && (!text.trim() || sameItem(last.at, at))) last.text += `\n${text}`;
      else regions.push({ line, text, at });
    });
  return regions;
}

/** The items whose text belongs to what is selected on the canvas. */
export function selectedItems(project: Project, nodes: string[], item: At | null): At[] {
  if (item) return [item];
  const flow = mainFlow(project);
  return nodes.flatMap((id): At[] => {
    const instructionId = instructionIdOf(id);
    if (instructionId) return [{ list: 'instructions', id: instructionId }];
    const node = flow.nodes.find((entry) => entry.id === id);
    if (!node) return [];
    if (node.type === 'start') return [{ list: 'flows', id: flow.id }];
    const itemId = itemOf(node);
    const lists = { ...listFor, start: null, end: null, decision: null, ask: null, gate: null };
    const list = lists[node.type];
    return [{ list: 'steps', id }, ...(list && itemId ? [{ list, id: itemId }] : [])];
  });
}

const isIn = (items: At[], at: At | undefined) => items.some((item) => sameItem(item, at));
export const isShown = (region: Region, items: At[]) => isIn(items, region.at);

/** The file that shows the selection best: its own file first, then any file that mentions it. */
export function fileFor(files: LinkedFile[], items: At[], current: string | null) {
  const mentions = (file: LinkedFile) =>
    isIn(items, file.owner) || file.links.some(({ at }) => isIn(items, at));
  const open = files.find((file) => file.path === current);
  if (items.length === 0 || (open && mentions(open))) return current;
  const own = files.find((file) => isIn(items, file.owner));
  return (own ?? files.find(mentions))?.path ?? current;
}
