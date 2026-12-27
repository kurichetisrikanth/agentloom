import type { Project } from '../model/project.ts';
import type { Problem } from '../problems.ts';
import { containsSecret } from './secrets.ts';
import { workflowRules } from './workflow.ts';

/** Rules about the project itself, whichever tool the files are for. */
export function projectRules(project: Project): Problem[] {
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

  const flow = project.flows[0];
  const empty = [
    ...project.instructions.map(({ id, title, body }) => ({ id, title, text: body })),
    ...project.skills
      .filter((skill) => !skill.existing)
      .map(({ id, title, body }) => ({ id, title, text: body })),
    ...(flow?.nodes ?? []).flatMap((node) =>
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
  if (flow) problems.push(...workflowRules(project, flow));
  if (flow?.mode === 'guided') {
    const [start] = flow.nodes.filter((node) => node.type === 'start');
    const next = flow.edges.find((edge) => edge.from === start?.id)?.to;
    const firstStep = flow.nodes.find((node) => node.id === next);
    if (firstStep && firstStep.type !== 'agent' && firstStep.type !== 'end') {
      error(
        'V18',
        'A Guided workflow must start with an agent, because you start it by selecting one.',
        firstStep.id,
      );
    }
    for (const agent of project.agents) {
      const uses = flow.nodes.filter((node) => node.type === 'agent' && node.agentId === agent.id);
      if (uses.length > 1) {
        error(
          'V19',
          `Agent "${agent.name}" is used in ${uses.length} steps. In a Guided workflow each step needs its own agent, so duplicate it.`,
          agent.id,
        );
      }
    }
  }
  return problems;
}
