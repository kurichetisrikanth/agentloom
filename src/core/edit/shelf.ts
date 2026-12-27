import { parseProject } from '../model/parse.ts';
import type { Project } from '../model/project.ts';
import { paste } from './clip.ts';
import type { NewId } from './flow.ts';
import { itemOf, type LibraryKind, newProject } from './items.ts';

export type ShelfKind = LibraryKind | 'subflow';

/** One library item with everything it needs, as a project of its own. It fits into any other. */
export function pack(project: Project, id: string): Project {
  const used = new Set([id]);
  const flows = project.flows.slice(1).filter((flow) => flow.id === id);
  for (const node of flows.flatMap((flow) => flow.nodes)) used.add(itemOf(node) ?? '');
  const agents = project.agents.filter((agent) => used.has(agent.id));
  for (const { instructionIds, skillIds, mcp } of agents) {
    for (const need of [...instructionIds, ...skillIds]) used.add(need);
    for (const { serverId } of mcp) used.add(serverId);
  }
  const has = (item: { id: string }) => used.has(item.id);
  const steps = new Set(flows.flatMap((flow) => flow.nodes.map((node) => node.id)));
  const empty = newProject('library');
  return {
    ...empty,
    agents,
    instructions: project.instructions.filter(has),
    skills: project.skills.filter(has),
    mcpServers: project.mcpServers.filter(has),
    // Its own Start and End must not have the same IDs as those of the sub-flow.
    flows: [
      {
        ...(empty.flows[0] ?? project.flows[0]),
        nodes: [],
        edges: [],
      } as Project['flows'][number],
      ...flows,
    ],
    view: {
      positions: Object.fromEntries(
        Object.entries(project.view.positions).filter(([step]) => steps.has(step)),
      ),
    },
  };
}

/** Adds a packed item to a project. What the project already has is used, not copied. */
export function unpack(project: Project, packed: unknown, id: string, newId: NewId) {
  const result = parseProject(packed);
  if (!result.ok) return null;
  const { project: next, at } = paste(project, result.project, { x: 0, y: 0 }, newId, true);
  return { project: next, id: at(id) };
}
