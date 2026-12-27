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
import type { Plan, Step } from '../../compile/plan.ts';
import type { Project, Skill } from '../../model/project.ts';
import type { OutputFile } from '../../problems.ts';
import { guidedPlaces, messageFor } from './agents.ts';
import { paths } from './paths.ts';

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
    ...(plan.type === 'line' && plan.flow.mode === 'command' ? [code(plan.flow.slug)] : []),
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
    plan.type === 'line'
      ? plan.steps.flatMap((step) => (step.type === 'skill' ? [step.skill.id] : []))
      : [],
  );
  return project.skills.filter((skill) => skill.kind === 'prompt' && !used.has(skill.id));
}

const guidance = 'Copilot follows these steps as guidance; nothing enforces the order.';

function guidedSection(plan: Plan, prompts: Skill[]) {
  const places = guidedPlaces(plan);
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
        ...places.map(({ step }, i) => [
          String(i + 1),
          `**${step.agent.name}**`,
          // The first message is the user's own request, so it is described rather than quoted.
          i === 0 ? messageFor(step, true) : code(messageFor(step)),
          step.node.expect || 'Its result, under the heading "Handover"',
        ]),
      ],
    ),
  );
}

function commandRow(step: Step, i: number, last: boolean) {
  const happens =
    step.type === 'agent'
      ? step.node.expect || `**${step.agent.name}** runs as a subagent and its result is shown`
      : step.node.expect || 'The result is shown';
  return [`${i + 1}. ${step.title}`, happens, last ? 'Finished' : 'Wait'];
}

function commandSection(plan: Extract<Plan, { type: 'line' }>, prompts: Skill[]) {
  return blocks(
    `Start a new chat with **Copilot** as the session target and the default agent selected. Type ${command(plan.flow)}.`,
    prompts.length > 0 && `Optional, before you start: type ${list(prompts.map(command), 'or')}.`,
    table(
      ['Step', 'What happens', 'What you do'],
      plan.steps.map((step, i) => commandRow(step, i, i === plan.steps.length - 1)),
    ),
    guidance,
  );
}

function runSection(project: Project, plan: Plan) {
  const prompts = optionalPrompts(project, plan);
  if (plan.type === 'line') {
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
  const guided = plan.type === 'line' && plan.flow.mode === 'guided';
  const text = blocks(
    `# Run guide: ${plan.type === 'none' ? project.name : plan.flow.name}`,
    filesSection(project, files),
    checkSection(project, plan),
    runSection(project, plan),
    `## ${plan.type === 'line' ? 5 : 4}. If something goes wrong`,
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
