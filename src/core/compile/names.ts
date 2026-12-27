import type { At } from '../edit/fields.ts';
import type { Project } from '../model/project.ts';
import { titleOf } from './plan.ts';

/** What an item or step is called in lists and messages. Steps of every workflow are found. */
export function itemName(project: Project, { list, id }: At): string {
  if (list === 'steps') {
    const node = project.flows.flatMap((flow) => flow.nodes).find((item) => item.id === id);
    return node ? titleOf(project, node) : '';
  }
  const items: { id: string; name?: string; title?: string }[] = project[list];
  const item = items.find((entry) => entry.id === id);
  return item?.name ?? item?.title ?? '';
}
