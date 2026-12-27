import type { AgentStep, Exit, Step, StepsPlan } from '../compile/plan.ts';
import type { Flow, Project } from '../model/project.ts';
import type { Stand } from '../targets/target.ts';

/**
 * A walk through the plan that the files are written from. It is only the list of ways taken, by
 * their place in the step, so going back means leaving out the last one.
 */
export type Ways = number[];

export type Taken = { from: Step; exit: Exit; index: number };
export type Place =
  | { type: 'step'; stand: Stand }
  /** The workflow is complete. */
  | { type: 'end' }
  /** A way was chosen more often than its limit allows. */
  | { type: 'limit'; from: Step; exit: Exit }
  /** A way that does not lead anywhere yet. */
  | { type: 'open'; from: Step | null };

export type Walk = {
  place: Place;
  taken: Taken[];
  /** The agent that worked last. */
  agent: AgentStep | null;
};

const count = (taken: Taken[], step: Step, index: number) =>
  taken.filter((way) => way.from === step && way.index === index).length;

/** Follows the chosen ways from the first step. Ways that do not exist are ignored. */
export function follow(plan: StepsPlan, ways: Ways): Walk {
  const taken: Taken[] = [];
  let agent: AgentStep | null = null;
  let step = plan.steps[0];
  if (!step) return { place: { type: 'open', from: null }, taken, agent };
  let last: Taken | null = null;
  for (let i = 0; ; i++) {
    const before: AgentStep | null = agent;
    if (step.type === 'agent') agent = step;
    const stand: Stand = {
      step,
      from: last?.from ?? null,
      by: last?.exit ?? null,
      agent: step.type === 'agent' ? before : agent,
    };
    const index = ways[i];
    const exit: Exit | undefined = index === undefined ? undefined : step.exits[index];
    if (index === undefined || !exit) return { place: { type: 'step', stand }, taken, agent };
    if (exit.limit && count(taken, step, index) >= exit.limit) {
      return { place: { type: 'limit', from: step, exit }, taken, agent };
    }
    last = { from: step, exit, index };
    taken.push(last);
    if (exit.to === 'end') return { place: { type: 'end' }, taken, agent };
    if (!exit.to) return { place: { type: 'open', from: step }, taken, agent };
    step = exit.to;
  }
}

/** Names a way out of a step. Stays the same as long as the project does. */
export const wayId = (step: Step, index: number) => `${step.number}:${index}`;

export type Choice = { id: string; step: Step; exit: Exit; index: number };

/** Every branch, choice, approval and rejection. When all were taken, every step was visited. */
export const choicesIn = (plan: StepsPlan): Choice[] =>
  plan.steps.flatMap((step) =>
    step.type === 'gate' || step.type === 'decision' || step.type === 'ask'
      ? step.exits.map((exit, index) => ({ id: wayId(step, index), step, exit, index }))
      : [],
  );

/** How often a way was taken in this walk. */
export const timesTaken = (walk: Walk, step: Step, index: number) => count(walk.taken, step, index);

/**
 * The shortest walk that ends by taking the given way. It passes every step at most once, so it
 * never runs into a limit.
 */
export function routeTo(plan: StepsPlan, { step, index }: Pick<Choice, 'step' | 'index'>): Ways {
  const start = plan.steps[0];
  if (!start) return [];
  const routes = new Map<Step, Ways>([[start, []]]);
  for (const [at, ways] of routes) {
    if (at === step) return [...ways, index];
    at.exits.forEach(({ to }, i) => {
      if (to && to !== 'end' && !routes.has(to)) routes.set(to, [...ways, i]);
    });
  }
  return [];
}

export type Trace = { nodes: Set<string>; lines: Set<string> };

/** The steps and lines on the canvas that belong to the ways that were taken. */
export function traceOf(project: Project, plan: StepsPlan, wayIds: Iterable<string>): Trace {
  const ids = new Set(wayIds);
  const lines = new Set<string>();
  const nodes = new Set<string>();
  const [first] = plan.steps;
  const leave = (flow: Flow | undefined, from: string | undefined) => {
    for (const edge of flow?.edges ?? []) if (edge.from === from) lines.add(edge.id);
  };
  const startOf = (flow: Flow | undefined) => flow?.nodes.find(({ type }) => type === 'start')?.id;
  const visit = (step: Step) => {
    nodes.add(step.node.id);
    if (step.use) {
      nodes.add(step.use);
      leave(step.part, startOf(step.part));
    }
  };
  leave(plan.flow, startOf(plan.flow));
  if (first) visit(first);
  for (const step of plan.steps) {
    step.exits.forEach(({ line, to }, i) => {
      if (!ids.has(wayId(step, i))) return;
      visit(step);
      if (line) lines.add(line);
      if (to && to !== 'end') visit(to);
      // Leaving a sub-flow also follows the line after the step that uses it.
      const inside = to && to !== 'end' && (to.use === step.use || to.node.id === step.use);
      if (step.use && to && !inside) leave(plan.flow, step.use);
    });
  }
  for (const { edges } of project.flows) {
    for (const { id, from, to } of edges) {
      if (!lines.has(id)) continue;
      nodes.add(from);
      if (to) nodes.add(to);
    }
  }
  return { nodes, lines };
}
