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

function approval(plan: StepsPlan, gate: GateStep, title: string): RunStep {
  const guided = plan.flow.mode === 'guided';
  const { reject } = guided ? guidedApproval(plan, gate) : chatApproval(gate);
  const next = exitOf(gate, 'approved')?.to;
  const yes =
    guided && next && next !== 'end' && next.type === 'agent'
      ? `To approve, continue with ${next.agent.name}.`
      : 'To approve, say so.';
  return {
    title,
    ...(gate.node.checklist.length > 0 && { checklist: gate.node.checklist.map(oneLine) }),
    note: `${yes} To reject, ${plain(reject)}`,
  };
}

function guidedSteps(plan: StepsPlan): RunStep[] {
  let number = 0;
  return plan.steps.flatMap((step): RunStep[] => {
    switch (step.type) {
      case 'agent': {
        number++;
        const isFirst = number === 1;
        const message = messageFor(step, isFirst);
        return [
          {
            title: `${number}. ${step.title}`,
            select: step.agent.name,
            // The first message is the user's own request, so there is nothing to copy.
            ...(isFirst ? { note: `Send: ${sentence(message)}` } : { send: message }),
            expect: step.node.expect || 'Its result, under the heading "Handover"',
          },
        ];
      }
      case 'gate':
        return [approval(plan, step, `Approval: ${oneLine(step.title)}`)];
      case 'ask':
        return [{ title: `Question: ${step.title}`, note: `Answer ${choices(step)}.` }];
      case 'decision':
        return [{ title: `Decision: ${step.title}`, note: 'The agent answers and says why.' }];
      default:
        return [];
    }
  });
}

function chatSteps(plan: StepsPlan): RunStep[] {
  const { flow } = plan;
  const start: RunStep =
    flow.mode === 'coordinated'
      ? { title: 'Start the workflow', select: coordinatorName(flow), note: 'Send your request.' }
      : { title: 'Start the workflow', ...typed(flow) };
  const steps = plan.steps.map((step): RunStep => {
    const title = headingOf(step);
    if (step.type === 'gate') return approval(plan, step, title);
    if (step.type === 'ask') return { title, note: `Answer ${choices(step)}.` };
    if (step.type === 'decision') return { title, note: 'Copilot chooses. Check its reason.' };
    if (step.type === 'subflow') return { title, note: 'Its own steps follow.' };
    return { title, expect: step.node.expect || 'Its result' };
  });
  return [start, ...steps];
}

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
