import { type At, find } from '@/core/edit/fields';
import { mainFlow } from '@/core/edit/flow';
import type { Project } from '@/core/model/project';

/** "Planner and Reviewer", "2 steps", or nothing if an item is not used. */
export function usesOf(project: Project, { list, id }: At): { names: string[]; shared: boolean } {
  if (list === 'flows' || list === 'steps') return { names: [], shared: false };
  const agents = project.agents.filter((agent) =>
    [
      ...agent.instructionIds,
      ...agent.skillIds,
      ...agent.mcp.map((entry) => entry.serverId),
    ].includes(id),
  );
  const steps = mainFlow(project).nodes.filter(
    (node) =>
      (list === 'agents' && node.type === 'agent' && node.agentId === id) ||
      (list === 'skills' && node.type === 'skill' && node.skillId === id) ||
      (list === 'mcpServers' && node.type === 'mcp' && node.serverId === id),
  ).length;
  const scope =
    list === 'instructions' ? find(project, { list: 'instructions', id })?.scope : undefined;
  return {
    names: [
      ...agents.map((agent) => agent.name),
      ...(steps > 0 ? [`${steps} step${steps > 1 ? 's' : ''}`] : []),
      ...(scope?.type === 'repository' ? ['the whole project'] : []),
      ...(scope?.type === 'files' ? [`files that match ${scope.applyTo || 'the pattern'}`] : []),
    ],
    shared: agents.length + steps > 1,
  };
}
