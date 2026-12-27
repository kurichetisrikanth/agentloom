import type { AgentStep, Exit, GateStep, Step, StepsPlan } from './plan.ts';

const isStep = (to: Exit['to']): to is Step => to !== null && to !== 'end';

/** Every step that can run, starting from one, without any of the given gates being approved. */
function withoutApproval(from: Step | undefined, gates: GateStep[]): Set<Step> {
  const found = new Set<Step>();
  const queue = from ? [from] : [];
  for (let step = queue.pop(); step; step = queue.pop()) {
    if (found.has(step)) continue;
    found.add(step);
    const closed = step.type === 'gate' && gates.includes(step);
    for (const { kind, to } of step.exits) {
      if (isStep(to) && !(closed && kind === 'approved')) queue.push(to);
    }
  }
  return found;
}

export const strictGates = (plan: StepsPlan) =>
  plan.steps.filter(
    (step): step is GateStep => step.type === 'gate' && step.node.strength === 'strict',
  );

const agents = (steps: Iterable<Step>) =>
  [...steps].filter((step): step is AgentStep => step.type === 'agent');

/** The agents that can run before a gate is approved and lead to it, and those that need it. */
export function sidesOf(plan: StepsPlan, gate: GateStep) {
  const open = withoutApproval(plan.steps[0], [gate]);
  return {
    before: agents(open).filter((step) => withoutApproval(step, [gate]).has(gate)),
    after: agents(plan.steps).filter((step) => !open.has(step)),
  };
}

/** Agents that never run without the approval of at least one Strict gate. */
export function protectedAgents(plan: StepsPlan): Set<string> {
  const open = withoutApproval(plan.steps[0], strictGates(plan));
  const free = new Set(agents(open).map((step) => step.agent.id));
  const all = agents(plan.steps).map((step) => step.agent.id);
  return new Set(all.filter((id) => !free.has(id)));
}
