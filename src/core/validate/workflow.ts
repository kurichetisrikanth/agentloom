import { list } from '../compile/markdown.ts';
import { hasSteps, titleOf } from '../compile/plan.ts';
import {
  branchLimits,
  endlessLines,
  exitName,
  exitsOf,
  hasOneNext,
  isBranching,
  reach,
} from '../model/graph.ts';
import type { Flow, FlowNode, Project } from '../model/project.ts';
import type { FixName, Problem } from '../problems.ts';

/** V06 and V23: every step can be reached and leads somewhere, and every loop ends. */
export function workflowRules(project: Project, flow: Flow): Problem[] {
  if (!hasSteps(flow)) return [];
  const problems: Problem[] = [];
  const error = (id: string, message: string, itemId: string, fixes?: FixName[]) =>
    problems.push({ id, level: 'error', message, itemId, ...(fixes && { fixes }) });
  const toEnd: FixName[] | undefined = flow.nodes.some((node) => node.type === 'end')
    ? ['connect-end']
    : undefined;
  const name = (node: FlowNode) => `"${titleOf(project, node)}"`;

  const starts = flow.nodes.filter((node) => node.type === 'start');
  const [start] = starts;
  if (!start || starts.length > 1) {
    error('V06', `"${flow.name}" needs exactly one Start.`, flow.id);
    return problems;
  }

  const reached = reach(flow.edges, start.id);
  for (const node of flow.nodes) {
    if (node.type === 'end') continue;
    if (node !== start && !reached.has(node.id)) {
      error('V06', `Nothing leads to ${name(node)}. Connect it or delete it.`, node.id);
      continue;
    }
    const exits = exitsOf(flow, node.id);
    if (hasOneNext(node) && !exits.some((edge) => edge.to)) {
      error('V06', `${name(node)} leads nowhere. Connect it to a step or to End.`, node.id, toEnd);
    }
    if (hasOneNext(node) && exits.length > 1) {
      error('V06', `${name(node)} has several next steps. Use a decision to choose.`, node.id);
    }
    if (!isBranching(node)) continue;
    for (const edge of exits.filter((exit) => !exit.to)) {
      error(
        'V06',
        `"${exitName(edge) || 'A branch'}" of ${name(node)} leads nowhere. Connect it to a step or to End.`,
        node.id,
        toEnd,
      );
    }
    if (node.type === 'gate') {
      const kinds = exits.map((edge) => edge.kind).join();
      if (kinds !== 'approved,rejected') {
        error(
          'V06',
          `${name(node)} needs one way for approval and one for rejection. Delete it and add it again.`,
          node.id,
        );
      }
      continue;
    }
    const [least, most] = branchLimits[node.type];
    const what = node.type === 'ask' ? 'choices' : 'branches';
    if (exits.length < least || exits.length > most) {
      error('V23', `${name(node)} needs ${least} to ${most} ${what}.`, node.id);
    }
    const names = exits.map((edge) => exitName(edge).trim().toLowerCase());
    if (names.includes('')) error('V23', `${name(node)} has ${what} without a name.`, node.id);
    if (new Set(names).size < names.length) {
      error('V23', `${name(node)} has ${what} with the same name.`, node.id);
    }
    if (exits.filter((edge) => edge.otherwise).length > 1) {
      error('V23', `${name(node)} can have only one "otherwise".`, node.id);
    }
  }

  const endless = endlessLines(flow.edges);
  if (endless.length > 0) {
    const ids = new Set(endless.map((edge) => edge.from));
    const inside = flow.nodes.filter((node) => ids.has(node.id));
    const place = inside.find((node) => isBranching(node)) ?? inside[0];
    error(
      'V06',
      `${list(inside.map(name))} can repeat forever. Set an attempt limit on the branch that goes back.`,
      place?.id ?? flow.id,
      // Without a branch in the loop there is nothing to put a limit on.
      place && isBranching(place) ? ['limit-loops'] : undefined,
    );
  }
  if (problems.length === 0 && !flow.nodes.some((n) => n.type === 'end' && reached.has(n.id))) {
    error('V06', `"${flow.name}" never reaches End.`, flow.id);
  }
  return problems;
}
