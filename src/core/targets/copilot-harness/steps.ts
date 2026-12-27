import { blocks, bullets, clean, code, list, oneLine, variables } from '../../compile/markdown.ts';
import type { BranchStep, Exit, GateStep, InlineStep, Step } from '../../compile/plan.ts';
import type { At } from '../../edit/fields.ts';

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

/** "Approve plan" is about a plan. Null when the title does not say it that simply. */
export const subjectOf = (title: string) =>
  /^approve (?:the )?(\S.*)$/i.exec(oneLine(title))?.[1] ?? null;

/** "3 rejected plans", or "3 rejections" when the title does not name one thing. */
export function rejections(count: number, title: string) {
  const thing = /^([a-z]+?)s?$/i.exec(subjectOf(title) ?? '')?.[1];
  // Words such as "strategy" or "access" have another plural.
  if (!thing || /(?:[sxyz]|[cs]h)$/i.test(thing))
    return `${count} rejection${count === 1 ? '' : 's'}`;
  return `${count} rejected ${thing}${count === 1 ? '' : 's'}`;
}

export const afterRejections = (limit: number, title: string) =>
  `After ${rejections(limit, title)}, stop and ask the user to rewrite the request.`;

export const exitOf = (step: GateStep, kind: 'approved' | 'rejected') =>
  step.exits.find((exit) => exit.kind === kind);

/** The text of an approval that is one of several numbered steps. */
export function gateText(step: GateStep, way: Way) {
  const { checklist, title } = step.node;
  const approved = exitOf(step, 'approved');
  const rejected = exitOf(step, 'rejected');
  const no = rejected ? way(rejected) : 'finish';
  const ask = /^(?:go|do) /.test(no) ? 'ask what to change, then ' : '';
  const limit = rejected?.limit ? ` ${afterRejections(rejected.limit, title)}` : '';
  return blocks(
    checklist.length > 0 && blocks('Ask the user to check:', bullets(checklist.map(oneLine))),
    'Ask the user to approve or reject, then stop and wait for the answer. Never approve for the user.',
    `- **Approved**: ${approved ? way(approved) : 'finish'}.\n- **Rejected**: ${ask}${no}.${limit}`,
  );
}

const kinds: Partial<Record<Step['type'], string>> = {
  decision: 'Decision: ',
  ask: 'Ask the user: ',
  gate: 'Approval: ',
};
export const headingOf = (step: Step, number = step.number) =>
  `${number}. ${kinds[step.type] ?? ''}${oneLine(step.title)}`;

export const isChoice = (step: Step): step is BranchStep =>
  step.type === 'decision' || step.type === 'ask';
export const isInline = (step: Step): step is InlineStep =>
  step.type === 'prompt' || step.type === 'skill' || step.type === 'mcp';
/** The user or Copilot chooses here what happens next. */
export const hasPaths = (step: Step) => isChoice(step) || step.type === 'gate';

/** Where the user finds a step on the canvas. */
export const stepAt = ({ node }: Step): At => ({ list: 'steps', id: node.id });

/** For a step without any way out. Validation blocks export then. */
export const NOWHERE: Exit = { kind: 'next', name: '', otherwise: false, to: 'end' };
