import { hasSteps, titleOf } from '../compile/plan.ts';
import type { Flow, Project } from '../model/project.ts';
import type { FixName, Problem } from '../problems.ts';

/** The sub-flows that the main workflow uses. */
export function partsOf(project: Project): Flow[] {
  const [main] = project.flows;
  const used = new Set(main?.nodes.flatMap((n) => (n.type === 'subflow' ? [n.flowId] : [])));
  return project.flows.filter((flow) => flow !== main && used.has(flow.id));
}

/** V17: a sub-flow exists, has steps, and is one level deep. Also V16 for gates in sub-flows. */
export function subflowRules(project: Project): Problem[] {
  const problems: Problem[] = [];
  const error = (id: string, message: string, itemId: string, fixes?: FixName[]) =>
    problems.push({ id, level: 'error', message, itemId, ...(fixes && { fixes }) });
  const [main] = project.flows;
  const parts = partsOf(project);

  for (const node of main?.nodes ?? []) {
    if (node.type !== 'subflow' || parts.some((flow) => flow.id === node.flowId)) continue;
    const isMain = node.flowId === main?.id;
    error(
      'V17',
      isMain
        ? 'The workflow uses itself as a sub-flow. Delete that step.'
        : 'A step uses a sub-flow that does not exist. Delete that step.',
      node.id,
      ['delete-step'],
    );
  }
  for (const flow of parts) {
    if (!hasSteps(flow)) {
      error('V17', `Sub-flow "${flow.name}" has no steps. Open it and add one.`, flow.id);
    }
    for (const node of flow.nodes) {
      if (node.type === 'subflow') {
        error(
          'V17',
          `Sub-flow "${titleOf(project, node)}" is used inside "${flow.name}". A sub-flow cannot contain another one.`,
          node.id,
          ['delete-step'],
        );
      }
      if (node.type === 'gate' && node.strength === 'strict') {
        error(
          'V16',
          `Gate "${node.title}" is Strict, but it is in the sub-flow "${flow.name}". Move it to the main workflow, or make it an Ask gate.`,
          node.id,
          ['ask-gate'],
        );
      }
    }
  }
  return problems;
}
