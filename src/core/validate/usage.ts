import type { Plan } from '../compile/plan.ts';
import { itemOf } from '../edit/items.ts';
import { builtInToolSchema, type Project } from '../model/project.ts';
import type { Problem } from '../problems.ts';
import { partsOf } from './subflows.ts';

/** V10, V11 and V15: choices that are allowed, but probably not meant. */
export function usageRules(project: Project, plan: Plan): Problem[] {
  const problems: Problem[] = [];
  const { allowedModels } = project.target;

  for (const { id, name, tools, model, otherTools } of project.agents) {
    const hasAll = builtInToolSchema.options.every((tool) => tools.includes(tool));
    if (hasAll || otherTools?.includes('*')) {
      problems.push({
        id: 'V10',
        level: 'warning',
        message: `Agent "${name}" has every tool. Turn off the ones it does not need.`,
        itemId: id,
      });
    }
    if (model && !allowedModels.includes(model)) {
      problems.push({
        id: 'V11',
        level: 'warning',
        message: `Agent "${name}" uses the model "${model}", which is not in your list. Add it in the project settings, or use the model selected in chat.`,
        itemId: id,
        fixes: ['default-model'],
      });
    }
  }

  const unused = (id: string, message: string) =>
    problems.push({ id: 'V15', level: 'info', message, itemId: id, fixes: ['delete-item'] });
  // The first workflow is always there. The others count only when a step uses them.
  const flows = [...project.flows.slice(0, 1), ...partsOf(project)];
  const used = new Set([
    ...flows.flatMap((flow) => flow.nodes.flatMap((node) => itemOf(node) ?? [])),
    ...project.agents.flatMap((agent) => [
      ...agent.instructionIds,
      ...agent.skillIds,
      ...agent.mcp.map((entry) => entry.serverId),
    ]),
  ]);
  if (plan.type === 'steps') {
    for (const { id, name } of project.agents) {
      if (!used.has(id)) unused(id, `Agent "${name}" is exported, but no step uses it.`);
    }
  }
  for (const { id, title, scope } of project.instructions) {
    if (scope.type === 'attached' && !used.has(id)) {
      unused(id, `Instruction "${title}" is not exported, because no agent uses it.`);
    }
  }
  for (const { id, title, kind, existing } of project.skills) {
    // A prompt is a command of its own, so it needs no other use.
    if (kind === 'prompt' || used.has(id)) continue;
    unused(
      id,
      existing
        ? `Skill "${title}" is not used by any agent or step.`
        : `Skill "${title}" is exported, but no agent or step uses it. Copilot may still load it by itself.`,
    );
  }
  for (const { id, name, connection } of project.mcpServers) {
    const isExported = project.target.includeMcpJson && connection.type !== 'existing';
    if (!used.has(id) && !isExported) {
      unused(id, `MCP server "${name}" is not used by any agent or step.`);
    }
  }
  for (const { id, name } of project.flows.slice(1)) {
    if (!flows.some((flow) => flow.id === id)) {
      unused(id, `Sub-flow "${name}" is not exported, because no step uses it.`);
    }
  }
  return problems;
}
