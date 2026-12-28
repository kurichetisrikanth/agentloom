import { fileOf, join, linked } from '../../compile/linked.ts';
import {
  blocks,
  bullets,
  clean,
  code,
  list,
  oneLine,
  quote,
  variables,
} from '../../compile/markdown.ts';
import type { Exit, Step, StepsPlan } from '../../compile/plan.ts';
import type { Skill } from '../../model/project.ts';
import { frontmatter } from './frontmatter.ts';
import { paths } from './paths.ts';
import {
  askForVariables,
  choiceText,
  gateText,
  headingOf,
  inlineWork,
  isChoice,
  isInline,
  NOWHERE,
  stepAt,
  type Way,
} from './steps.ts';

const NEEDED = '## Information needed';
/** An imported workflow already asks for its variables. */
const ASKS = new RegExp(`^${NEEDED}$`, 'm');

export function renderSkill(skill: Skill) {
  const manual = skill.kind === 'prompt';
  return fileOf(
    paths.skill(skill.slug),
    frontmatter(
      {
        name: skill.slug,
        description: skill.description.trim(),
        'argument-hint': skill.argumentHint || undefined,
        'disable-model-invocation': manual || undefined,
      },
      skill.extra,
    ),
    join(manual && !ASKS.test(skill.body) && askForVariables(skill.body), skill.body),
    '\n',
    { list: 'skills', id: skill.id },
  );
}

const way: Way = ({ to }) => (to && to !== 'end' ? `go to step ${to.number}` : 'finish');

const enter = (to: Exit['to']) =>
  to && to !== 'end' ? `Start at step ${to.number}.` : 'There is nothing to do.';

function stepText(step: Step, first: boolean) {
  if (isChoice(step)) return choiceText(step, way);
  if (step.type === 'gate') return gateText(step, way);
  if (step.type === 'subflow') {
    const { to } = step.exits[0] ?? NOWHERE;
    return blocks(step.flow.description, `This step has steps of its own. ${enter(to)}`);
  }
  const then = `Then ${way(step.exits[0] ?? NOWHERE)}.`;
  if (step.type !== 'agent') {
    const work = inlineWork(step);
    // A single paragraph reads best with the ending on the same line.
    return /\n/.test(work) ? blocks(work, then) : `${work} ${then}`;
  }
  const task = clean(step.node.task);
  const start = `Start the **${step.agent.name}** agent as a subagent${task ? ' with this task:' : '.'}`;
  const context = first
    ? "Include the user's full description. Show its result."
    : "Include the user's request and the results of earlier steps. Show its result.";
  return blocks(
    /["\n]/.test(task)
      ? blocks(start, quote(task), context)
      : `${start} ${task ? `"${task}" ` : ''}${context}`,
    'If you cannot start it, say so and stop.',
    then,
  );
}

const textOf = (step: Step) =>
  step.type === 'agent'
    ? step.node.task
    : step.type === 'subflow'
      ? step.flow.description
      : isInline(step)
        ? inlineWork(step)
        : '';

/** Every step as a numbered section, and what the user has to provide first. */
export function workflowText({ steps }: StepsPlan) {
  const needed = variables(steps.map(textOf).join('\n'));
  return join(
    needed.length > 0 &&
      blocks(
        NEEDED,
        bullets(needed.map(code)),
        "Take these from the user's message. Before step 1, ask for any that are missing.",
      ),
    '## Steps',
    ...steps.map((step, i) => {
      const isFirst = steps.slice(0, i).every((other) => other.type === 'subflow');
      const heading = `${step.part ? '####' : '###'} ${headingOf(step)}`;
      return linked(blocks(heading, stepText(step, isFirst)), stepAt(step));
    }),
  );
}

/** No field limits which agents Copilot starts, so the text has to. Empty without agents. */
export function onlyTheseAgents({ steps }: StepsPlan) {
  const agents = new Set(
    steps.flatMap((step) => (step.type === 'agent' ? [`**${step.agent.name}**`] : [])),
  );
  return agents.size > 0
    ? `Start only these agents: ${list([...agents])}. Never start a general-purpose agent.`
    : '';
}

/** Copilot has been seen to give a general-purpose agent the name of the real one. */
function agentRule(plan: StepsPlan) {
  const rule = onlyTheseAgents(plan);
  return rule && `${rule} Do not give another agent one of these names either.`;
}

export const FOLLOW =
  "Follow this workflow for the user's request. Start at step 1 and go only where a step sends you. Before each step, say its number and name.";

export function renderWorkflowSkill(plan: StepsPlan) {
  const { flow } = plan;
  return fileOf(
    paths.skill(flow.slug),
    frontmatter({
      name: flow.slug,
      description: flow.description.trim(),
      'argument-hint': flow.argumentHint || undefined,
      'disable-model-invocation': true,
    }),
    join(oneLine(`${FOLLOW} ${flow.intro ?? ''}`), agentRule(plan), workflowText(plan)),
    '\n',
    { list: 'flows', id: flow.id },
  );
}
