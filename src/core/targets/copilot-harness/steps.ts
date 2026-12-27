import { blocks, clean, code, list, oneLine, variables } from '../../compile/markdown.ts';
import type { BranchStep, Exit, InlineStep, Step } from '../../compile/plan.ts';

export const inlineTool = (server: string, tool: string) => `${server}/${tool}`;

/** Copilot does not fill variables in, so the text has to ask for them. */
export function askForVariables(text: string) {
  const found = variables(text);
  if (found.length === 0) return '';
  return `Fill in these values from the conversation, and ask for any that are missing: ${list(found.map(code))}.`;
}

/** What to do in a step that has no agent of its own. */
export function inlineWork(step: InlineStep) {
  switch (step.type) {
    case 'prompt':
      return clean(step.node.text);
    case 'skill':
      // A prompt can only be started by the user, so its text is written out instead.
      return step.skill.kind === 'prompt'
        ? blocks(step.skill.body, step.node.task)
        : blocks(`Use the ${code(step.skill.slug)} skill.`, step.node.task);
    case 'mcp':
      return blocks(
        `Use the ${code(inlineTool(step.server.name, step.node.tool))} tool.`,
        step.node.task,
      );
  }
}

/** Says where a way out leads, such as "go to step 3". Differs between run modes. */
export type Way = (exit: Exit) => string;

export const times = (n: number) => `${n} time${n === 1 ? '' : 's'}`;

const limitText = ({ limit }: Exit) =>
  limit
    ? ` Do this at most ${times(limit)}. After that, stop and ask the user how to continue.`
    : '';

function branchText(exit: Exit, way: Way) {
  const condition = oneLine(exit.condition ?? '').replace(/[.:]$/, '');
  const name = `**${oneLine(exit.name)}**${condition ? `, ${condition}` : ''}`;
  return `- ${name}: ${way(exit)}.${limitText(exit)}`;
}

/** The text of a step that chooses what comes next. */
export function choiceText(step: BranchStep, way: Way) {
  const branches = step.exits.map((exit) => branchText(exit, way)).join('\n');
  if (step.type === 'ask') {
    return blocks('Ask, then stop and wait for the answer. Do not choose for the user.', branches);
  }
  return blocks(
    branches,
    !step.exits.some((exit) => exit.otherwise) && 'If no branch fits, stop and ask the user.',
    'Say which branch you chose, and why, in one sentence.',
  );
}

const kinds: Partial<Record<Step['type'], string>> = {
  decision: 'Decision: ',
  ask: 'Ask the user: ',
};
export const headingOf = (step: Step, number = step.number) =>
  `${number}. ${kinds[step.type] ?? ''}${oneLine(step.title)}`;

export const isChoice = (step: Step): step is BranchStep =>
  step.type === 'decision' || step.type === 'ask';
