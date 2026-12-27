import { list, oneLine } from '../../compile/markdown.ts';
import type { GateStep, Plan, Step, StepsPlan } from '../../compile/plan.ts';
import type { Project, Skill } from '../../model/project.ts';
import type { RunStep } from '../target.ts';
import { messageFor } from './agents.ts';
import { coordinatorName } from './coordinator.ts';
import { chatApproval, guidedApproval, optionalPrompts } from './run-guide.ts';
import { exitOf, headingOf } from './steps.ts';

type Command = { slug: string; argumentHint?: string | undefined };

/** The message for a command, ready to be completed with the user's own words. */
const typed = ({ slug, argumentHint }: Command) => ({
  send: `/${slug} `,
  note: `After it, write the ${oneLine((argumentHint ?? '').replace(/[[\]]/g, ' ')) || 'request'}.`,
});

const plain = (text: string) => text.replace(/\*\*/g, '');
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const choices = (step: Step) =>
  list(
    step.exits.map((exit) => `"${oneLine(exit.name)}"`),
    'or',
  );

const optional = (prompt: Skill): RunStep => ({
  title: `Optional: ${prompt.title}`,
  ...typed(prompt),
  ...(prompt.expect && { expect: prompt.expect }),
});

type Work = Omit<RunStep, 'title'>;

export const approvalOf = (plan: StepsPlan, gate: GateStep) => {
  const { strength, reject } =
    plan.flow.mode === 'guided' ? guidedApproval(plan, gate) : chatApproval(gate);
  return { strength, reject: plain(reject) };
};

function approval(plan: StepsPlan, gate: GateStep): Work {
  const next = exitOf(gate, 'approved')?.to;
  const yes =
    plan.flow.mode === 'guided' && next && next !== 'end' && next.type === 'agent'
      ? `To approve, continue with ${next.agent.name}.`
      : 'To approve, say so.';
  return {
    ...(gate.node.checklist.length > 0 && { checklist: gate.node.checklist.map(oneLine) }),
    note: `${yes} To reject, ${approvalOf(plan, gate).reject}`,
  };
}

/** What the user does in one step. Null when nothing is left to do for them. */
export function guidedWork(plan: StepsPlan, step: Step): Work | null {
  switch (step.type) {
    case 'agent': {
      const isFirst = step === plan.steps.find(({ type }) => type === 'agent');
      const message = messageFor(step, isFirst);
      return {
        select: step.agent.name,
        // The first message is the user's own request, so there is nothing to copy.
        ...(isFirst ? { note: `Send: ${sentence(message)}` } : { send: message }),
        expect: step.node.expect || 'Its result, under the heading "Handover"',
      };
    }
    case 'gate':
      return approval(plan, step);
    case 'ask':
      return { note: `Answer ${choices(step)}.` };
    case 'decision':
      return { note: 'The agent answers and says why.' };
    default:
      return null;
  }
}

const guidedTitles: Partial<Record<Step['type'], string>> = {
  gate: 'Approval: ',
  ask: 'Question: ',
  decision: 'Decision: ',
};

function guidedSteps(plan: StepsPlan): RunStep[] {
  let number = 0;
  return plan.steps.flatMap((step): RunStep[] => {
    const work = guidedWork(plan, step);
    if (!work) return [];
    const kind = step.type === 'agent' ? `${++number}. ` : guidedTitles[step.type];
    const title = step.type === 'gate' ? oneLine(step.title) : step.title;
    return [{ title: `${kind}${title}`, ...work }];
  });
}

export function chatWork(plan: StepsPlan, step: Step): Work {
  if (step.type === 'gate') return approval(plan, step);
  if (step.type === 'ask') return { note: `Answer ${choices(step)}.` };
  if (step.type === 'decision') return { note: 'Copilot chooses. Check its reason.' };
  if (step.type === 'subflow') return { note: 'Its own steps follow.' };
  return { expect: step.node.expect || 'Its result' };
}

export const chatStart = ({ flow }: StepsPlan): RunStep =>
  flow.mode === 'coordinated'
    ? { title: 'Start the workflow', select: coordinatorName(flow), note: 'Send your request.' }
    : { title: 'Start the workflow', ...typed(flow) };

const chatSteps = (plan: StepsPlan): RunStep[] => [
  chatStart(plan),
  ...plan.steps.map((step) => ({ title: headingOf(step), ...chatWork(plan, step) })),
];

/** What the user does at work, from the same plan as the run guide. */
export function runSteps(project: Project, plan: Plan): RunStep[] {
  if (plan.type === 'steps') {
    const own = plan.flow.mode === 'guided' ? guidedSteps(plan) : chatSteps(plan);
    return [...optionalPrompts(project, plan).map(optional), ...own];
  }
  return [
    ...project.agents.map(({ name }) => ({
      title: name,
      select: name,
      note: 'Describe the task.',
    })),
    ...project.skills.map((skill) => ({ title: skill.title, ...typed(skill) })),
  ];
}
