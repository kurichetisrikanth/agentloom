import type { Plan } from '../compile/plan.ts';
import type { Project } from '../model/project.ts';
import type { Problem } from '../problems.ts';
import { modeRules } from './modes.ts';
import { containsSecret } from './secrets.ts';
import { partsOf, subflowRules } from './subflows.ts';
import { usageRules } from './usage.ts';
import { workflowRules } from './workflow.ts';

/** Rules about the project itself, whichever tool the files are for. */
export function projectRules(project: Project, plan: Plan): Problem[] {
  const problems: Problem[] = [];
  const error = (id: string, message: string, itemId: string) =>
    problems.push({ id, level: 'error', message, itemId });

  for (const agent of project.agents) {
    const missing = (['description', 'role'] as const).filter((field) => !agent[field].trim());
    if (missing.length > 0) {
      error('V01', `Agent "${agent.name}" needs a ${missing.join(' and a ')}.`, agent.id);
    }
  }

  // The message never repeats the text, because messages may be shown, copied or logged.
  const items = [
    ...project.agents.map((item) => ({ item, label: `Agent "${item.name}"` })),
    ...project.instructions.map((item) => ({ item, label: `Instruction "${item.title}"` })),
    ...project.skills.map((item) => ({ item, label: `"${item.title}"` })),
    ...project.mcpServers.map((item) => ({ item, label: `MCP server "${item.name}"` })),
    ...project.flows.map((item) => ({ item, label: `Workflow "${item.name}"` })),
  ];
  for (const { item, label } of items) {
    if (containsSecret(item)) {
      error(
        'V05',
        `${label} contains text that looks like a secret. Use \${NAME} instead.`,
        item.id,
      );
    }
  }

  for (const instruction of project.instructions) {
    if (instruction.scope.type === 'files' && !instruction.scope.applyTo.trim()) {
      error(
        'V08',
        `Instruction "${instruction.title}" needs a file pattern, such as src/**/*.ts.`,
        instruction.id,
      );
    }
  }

  // A sub-flow that is not used is not exported either, so it may be unfinished.
  const flows = [...project.flows.slice(0, 1), ...partsOf(project)];
  const empty = [
    ...project.instructions.map(({ id, title, body }) => ({ id, title, text: body })),
    ...project.skills
      .filter((skill) => !skill.existing)
      .map(({ id, title, body }) => ({ id, title, text: body })),
    ...flows
      .flatMap(({ nodes }) => nodes)
      .flatMap((node) =>
        node.type === 'prompt' ? [{ id: node.id, title: node.title, text: node.text }] : [],
      ),
  ].filter(({ text }) => !text.trim());
  for (const { id, title } of empty) {
    problems.push({
      id: 'V22',
      level: 'warning',
      message: `"${title}" has no text yet.`,
      itemId: id,
    });
  }
  for (const flow of flows) problems.push(...workflowRules(project, flow));
  problems.push(...subflowRules(project));
  if (plan.type === 'steps') problems.push(...modeRules(plan));
  problems.push(...usageRules(project, plan));
  return problems;
}
