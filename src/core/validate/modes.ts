import { sidesOf, strictGates } from '../compile/gates.ts';
import { list } from '../compile/markdown.ts';
import type { StepsPlan } from '../compile/plan.ts';
import type { Agent } from '../model/project.ts';
import type { FixName, Problem } from '../problems.ts';

/** Tools that could do the work a Strict gate is there to hold back. */
const unsafeTools = (agent: Agent) => [
  ...agent.tools.filter((tool) => ['edit', 'execute', 'agent'].includes(tool)),
  // The app cannot tell whether an MCP tool changes something.
  ...(agent.mcp.length > 0 || agent.extra?.['mcp-servers'] ? ['MCP tools'] : []),
  ...(agent.otherTools ?? []),
];

const MANUAL = 'disable-model-invocation';

/** V25: the workflow starts an agent that its own file says only the user can start. */
function manualAgents(plan: StepsPlan): Problem[] {
  const agents = plan.steps.flatMap((step) => (step.type === 'agent' ? [step.agent] : []));
  return [...new Set(agents)]
    .filter((agent) => agent.extra?.[MANUAL] === true)
    .map((agent) => ({
      id: 'V25',
      level: 'warning',
      message: `The workflow starts agent "${agent.name}", but its imported field ${MANUAL} says only you can. Remove that field in the Tools tab, or use a Guided workflow.`,
      itemId: agent.id,
    }));
}

/** Rules that depend on how the workflow runs: V07, V09, V16, V18, V19 and V25. */
export function modeRules(plan: StepsPlan): Problem[] {
  const problems: Problem[] = [];
  const error = (id: string, message: string, itemId: string, fixes?: FixName[]) =>
    problems.push({ id, level: 'error', message, itemId, ...(fixes && { fixes }) });
  const gates = strictGates(plan);

  if (plan.flow.mode !== 'guided') {
    problems.push(...manualAgents(plan));
    // Those in sub-flows are reported by the rules for sub-flows.
    for (const { node } of gates.filter((gate) => !gate.part)) {
      error(
        'V16',
        `Gate "${node.title}" is Strict, which works only in a Guided workflow. Switch the workflow to Guided, or make it an Ask gate.`,
        node.id,
        ['guided', 'ask-gate'],
      );
    }
    return problems;
  }

  const [first] = plan.steps;
  if (first && first.type !== 'agent') {
    error(
      'V18',
      'A Guided workflow must start with an agent, because you start it by selecting one.',
      first.node.id,
    );
  }

  const onBothSides = new Set<string>();
  const unsafe = new Set<string>();
  for (const gate of gates) {
    const { before, after } = sidesOf(plan, gate);
    for (const { agent } of before) {
      if (after.some((step) => step.agent.id === agent.id) && !onBothSides.has(agent.id)) {
        onBothSides.add(agent.id);
        error(
          'V07',
          `Agent "${agent.name}" works before and after the Strict gate "${gate.title}". Duplicate it, so each side has its own agent.`,
          agent.id,
          ['split-agent'],
        );
      }
      const tools = unsafeTools(agent);
      if (tools.length > 0 && !unsafe.has(agent.id)) {
        unsafe.add(agent.id);
        error(
          'V09',
          `Agent "${agent.name}" comes before the Strict gate "${gate.title}" but has ${list(tools)}. Turn that off, or make it an Ask gate.`,
          agent.id,
          ['safe-tools'],
        );
      }
    }
    const next = gate.exits.find((exit) => exit.kind === 'approved')?.to;
    if (next && next !== 'end' && next.type !== 'agent') {
      error(
        'V07',
        `"${next.title}" comes right after the Strict gate "${gate.title}", so the agent before the gate would do it. Put an agent directly after the gate.`,
        next.node.id,
      );
    }
  }

  const steps = plan.steps.filter((step) => step.type === 'agent');
  for (const agent of new Set(steps.map((step) => step.agent))) {
    const uses = steps.filter((step) => step.agent === agent);
    const count = uses.length;
    if (count < 2 || onBothSides.has(agent.id)) continue;
    const part = uses.find(({ node }, i) => uses.findIndex((s) => s.node === node) < i)?.part;
    if (part) {
      error(
        'V19',
        `Sub-flow "${part.name}" is used more than once, so its agent "${agent.name}" would do several steps. In a Guided workflow each step needs its own agent, so use the sub-flow once.`,
        part.id,
      );
      continue;
    }
    error(
      'V19',
      `Agent "${agent.name}" is used in ${count} steps. In a Guided workflow each step needs its own agent, so duplicate it.`,
      agent.id,
      ['split-agent'],
    );
  }
  return problems;
}
