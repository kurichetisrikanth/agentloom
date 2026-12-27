import { create } from 'zustand';
import { planWorkflow, type Step, type StepsPlan } from '@/core/compile/plan';
import { mainFlow } from '@/core/edit/flow';
import type { Project } from '@/core/model/project';
import { follow, type Trace, traceOf, type Walk, type Ways, wayId } from '@/core/walk/walk';
import { select } from './canvas';
import { currentProject, showFlow, useProject } from './project';
import { useUi } from './ui';

type WalkState = {
  on: boolean;
  /** The ways taken since Start. Null while the walk is still at Start. */
  ways: Ways | null;
  /** Every way taken since the walkthrough was opened, also before going back. */
  seen: string[];
};

/** The walkthrough. It only looks at the project, and is never saved. */
export const useWalk = create<WalkState>()(() => ({ on: false, ways: null, seen: [] }));
export const isWalking = () => useWalk.getState().on;

type View = { plan: StepsPlan; walk: Walk | null; trace: Trace; here: Set<string>; line?: string };
let last: { project: Project; state: WalkState; view: View | null } | null = null;

const none: Trace = { nodes: new Set(), lines: new Set() };

/** The step on the canvas where the walk is, and the sub-flow that uses it. */
function stepsAt(plan: StepsPlan, walk: Walk | null): Step | 'start' | 'end' {
  if (!walk) return 'start';
  const { place } = walk;
  if (place.type === 'step') return place.stand.step;
  if (place.type === 'end') return 'end';
  return place.from ?? plan.steps[0] ?? 'start';
}

function viewOf(project: Project, state: WalkState): View | null {
  const plan = state.on ? planWorkflow(project) : null;
  if (plan?.type !== 'steps') return null;
  const walk = state.ways && follow(plan, state.ways);
  const at = stepsAt(plan, walk);
  const way = walk?.taken.at(-1);
  const here = new Set<string>();
  if (typeof at === 'string') {
    // Of several ends, the one that the last line leads to.
    const to = plan.flow.edges.find(({ id }) => id === way?.exit.line)?.to;
    const ends = plan.flow.nodes.filter(({ type }) => type === at).map(({ id }) => id);
    const end = to && ends.includes(to) ? to : ends[0];
    if (end) here.add(end);
  } else {
    here.add(at.node.id);
    if (at.use) here.add(at.use);
  }
  const trace = walk ? traceOf(project, plan, state.seen) : none;
  return { plan, walk, trace, here, ...(way?.exit.line && { line: way.exit.line }) };
}

/** Where the walk is. Worked out once for each move. */
export function walkView(project = currentProject(), state = useWalk.getState()) {
  if (last?.project !== project || last.state !== state) {
    last = { project, state, view: viewOf(project, state) };
  }
  return last.view;
}
export function useWalkView() {
  const project = useProject((s) => s.project);
  return walkView(project, useWalk());
}

/** Goes to the end of the given ways, and opens the sub-flow that this is in. */
export function walkTo(ways: Ways | null) {
  const plan = planWorkflow(currentProject());
  if (plan.type !== 'steps') return;
  const walk = ways && follow(plan, ways);
  const taken = walk?.taken.map(({ from, index }) => wayId(from, index)) ?? [];
  useWalk.setState((s) => ({ ways, seen: [...new Set([...s.seen, ...taken])] }));
  const at = stepsAt(plan, walk);
  showFlow(typeof at === 'string' ? null : (at.part?.id ?? null));
}

export const takeWay = (index: number) => {
  const { ways } = useWalk.getState();
  walkTo(ways ? [...ways, index] : []);
};
export const walkBack = () => {
  const { ways } = useWalk.getState();
  if (ways) walkTo(ways.length > 0 ? ways.slice(0, -1) : null);
};

/** Opens the walkthrough on the canvas. Returns false when there are no steps yet. */
export function startWalk() {
  if (planWorkflow(currentProject()).type !== 'steps') return false;
  const ui = useUi.getState();
  ui.setView('design');
  ui.setFocusMode(false);
  select([]);
  showFlow(null);
  useWalk.setState({ on: true, ways: null, seen: [] });
  return true;
}

export function leaveWalk() {
  if (isWalking()) useWalk.setState({ on: false, ways: null, seen: [] });
}

/** Where a node of the canvas is in the walk, or null without a walk. */
export function walkLook(project: Project, ids: string[]): 'here' | 'seen' | 'new' | null {
  const view = walkView();
  if (!view) return null;
  const known = mainFlow(project).nodes.filter(({ id }) => ids.includes(id));
  if (known.some(({ id }) => view.here.has(id))) return 'here';
  return known.some(({ id }) => view.trace.nodes.has(id)) ? 'seen' : 'new';
}

// Any change to the project, such as undo, makes the walk out of date.
useProject.subscribe((now, before) => {
  if (now.project !== before.project) leaveWalk();
});
useUi.subscribe(({ view, focusMode }) => {
  if (view !== 'design' || focusMode) leaveWalk();
});
