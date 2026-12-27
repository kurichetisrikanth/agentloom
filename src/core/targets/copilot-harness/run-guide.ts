import {
  blocks,
  bullets,
  code,
  list,
  numbered,
  oneLine,
  placeholders,
  table,
} from '../../compile/markdown.ts';
import type { Plan, Step, StepsPlan } from '../../compile/plan.ts';
import type { Project, Skill } from '../../model/project.ts';
import type { OutputFile } from '../../problems.ts';
import { messageFor } from './agents.ts';
import { paths } from './paths.ts';
import { isChoice } from './steps.ts';

/** `[bug description]` becomes "the bug description". */
const followedBy = (hint: string | undefined) => {
  const words = oneLine((hint ?? '').replace(/[[\]]/g, ' '));
  return words ? `followed by the ${words}` : 'followed by your request';
};

const command = (skill: { slug: string; argumentHint?: string | undefined }) =>
  `${code(`/${skill.slug}`)} ${followedBy(skill.argumentHint)}`;

function filesSection(project: Project, files: OutputFile[]) {
  const existing = project.skills.filter((skill) => skill.existing);
  const inFolder = files.filter((file) => file.path !== paths.merge);
  const found = [...new Set(files.flatMap((file) => placeholders(file.content)))];
  return blocks(
    '## 1. Add the files',
    'Extract the ZIP into an empty folder first. Then copy the `.github` folder into the root of your project.',
    table(
      ['File', 'If it already exists'],
      inFolder.map((file) => [code(file.path), 'Compare before replacing']),
    ),
    files.length > inFolder.length &&
      `Copy everything in ${code(paths.merge)} into ${code(paths.repositoryInstructions)}. If that file already has a block between the same two \`agentloom\` markers, replace only that block. Keep the rest of the file.`,
    existing.length > 0 &&
      `Not in the ZIP, because you said they already exist at work: ${list(existing.map((skill) => code(skill.slug)))}.`,
    `Placeholders to fill in: ${found.length > 0 ? list(found.map((name) => code(`{{${name}}}`))) : 'none'}. Settings to change: none.`,
  );
}

function checkSection(project: Project, plan: Plan) {
  const names = [
    ...project.agents.map((agent) => `**${agent.name}**`),
    ...project.skills.map((skill) => code(skill.slug)),
    ...(plan.type === 'steps' && plan.flow.mode === 'command' ? [code(plan.flow.slug)] : []),
    ...project.instructions
      .filter((instruction) => instruction.scope.type === 'files')
      .map((instruction) => code(instruction.slug)),
  ];
  return blocks(
    '## 2. Check that Copilot found them',
    numbered([
      'Open the project folder in VS Code.',
      'In the Command Palette, run **Chat: Open Customizations**.',
      `Check that ${list(names)} ${names.length === 1 ? 'is' : 'are'} listed.`,
    ]),
  );
}

/** Prompts the workflow does not use. The user can run them before it starts. */
function optionalPrompts(project: Project, plan: Plan): Skill[] {
  const used = new Set(
    plan.type === 'steps'
      ? plan.steps.flatMap((step) => (step.type === 'skill' ? [step.skill.id] : []))
      : [],
  );
  return project.skills.filter((skill) => skill.kind === 'prompt' && !used.has(skill.id));
}

const guidance = 'Copilot follows these steps as guidance; nothing enforces the order.';

const isDone = (step: Step) => step.exits.every(({ to }) => !to || to === 'end');
const answers = (step: Step) =>
  list(
    step.exits.map((exit) => `**${oneLine(exit.name)}**`),
    'or',
  );

function guidedSection(plan: StepsPlan, prompts: Skill[]) {
  let number = 0;
  const row = (step: Step) => {
    if (step.type === 'agent') {
      number++;
      return [
        String(number),
        `**${step.agent.name}**`,
        // The first message is the user's own request, so it is described rather than quoted.
        number === 1 ? messageFor(step, true) : code(messageFor(step)),
        step.node.expect || 'Its result, under the heading "Handover"',
      ];
    }
    if (step.type === 'decision') {
      return ['**Decision**', '-', '-', `The agent answers "${step.title}" and says why`];
    }
    if (step.type === 'ask') {
      return ['**Question**', '-', `Answer ${answers(step)}`, `It asks "${step.title}"`];
    }
    return null;
  };
  return blocks(
    'Start a new chat with **Copilot** as the session target. Use the same chat for every step.',
    table(
      ['Step', 'Select agent', 'Send', 'You should get'],
      [
        ...prompts.map((prompt) => [
          'Optional',
          'Default agent',
          command(prompt),
          prompt.expect || 'Its result',
        ]),
        ...plan.steps.flatMap((step) => {
          const cells = row(step);
          return cells ? [cells] : [];
        }),
      ],
    ),
    plan.steps.some(isChoice) &&
      'You will need only the steps on the chosen path. Each agent says which one is next.',
  );
}

function commandRow(step: Step) {
  const name = `${step.number}. ${step.title}`;
  if (step.type === 'decision') {
    return [name, 'Copilot chooses a branch and says why', 'Check the reason'];
  }
  if (step.type === 'ask') return [name, 'Copilot asks and waits', `Answer ${answers(step)}`];
  const happens =
    step.type === 'agent'
      ? step.node.expect || `**${step.agent.name}** runs as a subagent and its result is shown`
      : step.node.expect || 'The result is shown';
  return [name, happens, isDone(step) ? 'Finished' : 'Wait'];
}

function commandSection(plan: StepsPlan, prompts: Skill[]) {
  return blocks(
    `Start a new chat with **Copilot** as the session target and the default agent selected. Type ${command(plan.flow)}.`,
    prompts.length > 0 && `Optional, before you start: type ${list(prompts.map(command), 'or')}.`,
    table(['Step', 'What happens', 'What you do'], plan.steps.map(commandRow)),
    `${plan.steps.some(isChoice) ? 'You will see only the steps on the chosen path. ' : ''}${guidance}`,
  );
}

function runSection(project: Project, plan: Plan) {
  const prompts = optionalPrompts(project, plan);
  if (plan.type === 'steps') {
    return blocks(
      '## 3. Run the workflow',
      plan.flow.mode === 'command' ? commandSection(plan, prompts) : guidedSection(plan, prompts),
      '## 4. Approvals',
      'This workflow has no approval gates.',
    );
  }
  const uses = [
    ...project.agents.map((agent) => `Select **${agent.name}** and describe the task.`),
    ...project.skills.map((skill) => `Type ${command(skill)}.`),
  ];
  return blocks(
    '## 3. Use the agents and skills',
    plan.type === 'unsupported' &&
      `**The workflow is not included.** This version of AgentLoom cannot export ${plan.reason} yet, so the files contain no steps, order or approvals.`,
    'Start a new chat with **Copilot** as the session target. Then do any of these:',
    bullets(uses),
  );
}

export function renderRunGuide(project: Project, plan: Plan, files: OutputFile[]) {
  const guided = plan.type === 'steps' && plan.flow.mode === 'guided';
  const text = blocks(
    `# Run guide: ${plan.type === 'none' ? project.name : plan.flow.name}`,
    filesSection(project, files),
    checkSection(project, plan),
    runSection(project, plan),
    `## ${plan.type === 'steps' ? 5 : 4}. If something goes wrong`,
    table(
      ['Problem', 'Try'],
      [
        [
          'Agent not listed',
          'Check that the folder is at the project root and the session target is **Copilot**',
        ],
        ['Skill not listed', 'The folder name and `name` in `SKILL.md` must be identical'],
        [
          'Still missing',
          'Run **Developer: Policy Diagnostics**. Your organization may restrict custom files',
        ],
        ...(guided
          ? [
              [
                'An agent says earlier work is missing',
                'Use the same chat, or paste the earlier result into your message',
              ],
            ]
          : []),
      ],
    ),
  );
  return `${text}\n`;
}
