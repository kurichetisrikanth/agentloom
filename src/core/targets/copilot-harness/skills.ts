import { blocks, bullets, clean, code, oneLine, quote, variables } from '../../compile/markdown.ts';
import type { Plan, Step } from '../../compile/plan.ts';
import type { Skill } from '../../model/project.ts';
import { askForVariables, inlineWork } from './agents.ts';
import { withFrontmatter } from './frontmatter.ts';

export function renderSkill(skill: Skill) {
  const manual = skill.kind === 'prompt';
  return withFrontmatter(
    {
      name: skill.slug,
      description: skill.description.trim(),
      'argument-hint': skill.argumentHint || undefined,
      'disable-model-invocation': manual || undefined,
    },
    blocks(manual && askForVariables(skill.body), skill.body),
  );
}

function stepText(step: Step, index: number, last: boolean) {
  const then = last ? 'Then finish.' : `Then go to step ${index + 2}.`;
  if (step.type !== 'agent') {
    const work = inlineWork(step);
    // A single paragraph reads best with the ending on the same line.
    return /\n/.test(work) ? blocks(work, then) : `${work} ${then}`;
  }
  const task = clean(step.node.task);
  const start = `Start the **${step.agent.name}** agent as a subagent${task ? ' with this task:' : '.'}`;
  const context =
    index === 0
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

const textOf = (step: Step) => (step.type === 'agent' ? step.node.task : inlineWork(step));

export function renderWorkflowSkill({ flow, steps }: Extract<Plan, { type: 'line' }>) {
  const needed = variables(steps.map(textOf).join('\n'));
  return withFrontmatter(
    {
      name: flow.slug,
      description: flow.description.trim(),
      'argument-hint': flow.argumentHint || undefined,
      'disable-model-invocation': true,
    },
    blocks(
      oneLine(
        `Follow this workflow for the user's request. Start at step 1 and go only where a step sends you. Before each step, say its number and name. ${flow.intro ?? ''}`,
      ),
      needed.length > 0 &&
        blocks(
          '## Information needed',
          bullets(needed.map(code)),
          "Take these from the user's message. Before step 1, ask for any that are missing.",
        ),
      '## Steps',
      ...steps.flatMap((step, i) => [
        `### ${i + 1}. ${step.title}`,
        stepText(step, i, i === steps.length - 1),
      ]),
    ),
  );
}
