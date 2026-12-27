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
import type { AgentStep, GateStep, Plan, Step, StepsPlan } from '../../compile/plan.ts';
import type { Project, Skill } from '../../model/project.ts';
import type { OutputFile } from '../../problems.ts';
import { guidedPlaces, messageFor } from './agents.ts';
import { coordinatorName } from './coordinator.ts';
import { paths } from './paths.ts';
import { exitOf, hasPaths, isChoice, subjectOf } from './steps.ts';
import { HANDOFF_SETTING } from './tools.ts';

/** `[bug description]` becomes "the bug description". */
const followedBy = (hint: string | undefined) => {
  const words = oneLine((hint ?? '').replace(/[[\]]/g, ' '));
  return words ? `followed by the ${words}` : 'followed by your request';
};

const command = (skill: { slug: string; argumentHint?: string | undefined }) =>
  `${code(`/${skill.slug}`)} ${followedBy(skill.argumentHint)}`;

const usesButtons = (project: Project, plan: Plan) =>
  project.target.handoff === 'tool' && plan.type === 'steps' && plan.flow.mode === 'guided';

function filesSection(project: Project, plan: Plan, files: OutputFile[]) {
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
    `Placeholders to fill in: ${found.length > 0 ? list(found.map((name) => code(`{{${name}}}`))) : 'none'}.${usesButtons(project, plan) ? '' : ' Settings to change: none.'}`,
    usesButtons(project, plan) &&
      `Setting to change: turn on ${code(HANDOFF_SETTING)} to get buttons for the next agent. It is experimental. Without it, each agent says in words which one is next.`,
  );
}

function checkSection(project: Project, plan: Plan) {
  const names = [
    ...project.agents.map((agent) => `**${agent.name}**`),
    ...(plan.type === 'steps' && plan.flow.mode === 'coordinated'
      ? [`**${coordinatorName(plan.flow)}**`]
      : []),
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

/** "Check the plan" for a gate called "Approve plan". */
function checkText({ node }: GateStep) {
  const subject = subjectOf(node.title);
  return subject ? `Check the ${subject}` : `Check: ${oneLine(node.title)}`;
}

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
    if (step.type === 'gate') {
      return ['**Approval**', '-', `${checkText(step)} (section 4)`, '-'];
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
  if (step.type === 'gate') {
    return [
      name,
      'Copilot asks for your approval and waits',
      `${checkText(step)} (section 4), then approve or reject`,
    ];
  }
  if (step.type === 'ask') return [name, 'Copilot asks and waits', `Answer ${answers(step)}`];
  const happens =
    step.type === 'agent'
      ? step.node.expect || `**${step.agent.name}** runs as a subagent and its result is shown`
      : step.node.expect || 'The result is shown';
  return [name, happens, isDone(step) ? 'Finished' : 'Wait'];
}

function commandSection(plan: StepsPlan, prompts: Skill[]) {
  const { flow } = plan;
  return blocks(
    flow.mode === 'coordinated'
      ? `Start a new chat with **Copilot** as the session target. Select the **${coordinatorName(flow)}** agent and send your request. It starts the other agents itself.`
      : `Start a new chat with **Copilot** as the session target and the default agent selected. Type ${command(flow)}.`,
    prompts.length > 0 && `Optional, before you start: type ${list(prompts.map(command), 'or')}.`,
    table(['Step', 'What happens', 'What you do'], plan.steps.map(commandRow)),
    `${plan.steps.some(hasPaths) ? 'You will see only the steps on the chosen path. ' : ''}${guidance}`,
  );
}

const bold = (step: AgentStep) => `**${step.agent.name}**`;
const plainNames = (steps: AgentStep[]) => list(steps.map((step) => step.agent.name));

function guidedApproval(plan: StepsPlan, gate: GateStep) {
  const before = guidedPlaces(plan).flatMap(({ step, after }) =>
    Array.isArray(after) && after.includes(gate) ? [step] : [],
  );
  const many = before.length > 1;
  const next = exitOf(gate, 'approved')?.to;
  const agent = next && next !== 'end' && next.type === 'agent' ? next : null;
  const back = exitOf(gate, 'rejected')?.to;
  const strength =
    gate.node.strength === 'strict'
      ? `${plainNames(before)} ${many ? 'have' : 'has'} no edit or terminal tools${agent ? `, and other agents cannot start ${agent.agent.name}. Work continues only when you start it` : ''}.`
      : `${plainNames(before)} ${many ? 'are' : 'is'} told to stop and wait for you, but nothing enforces it.`;
  const reject =
    !back || back === 'end'
      ? 'say so. The workflow then ends.'
      : back.type !== 'agent'
        ? 'say what to change.'
        : before.includes(back)
          ? `stay with ${bold(back)} and say what to change.`
          : `select ${bold(back)} and say what to change.`;
  return { strength, reject };
}

function chatApproval(gate: GateStep) {
  const back = exitOf(gate, 'rejected')?.to;
  return {
    strength: 'Copilot is told to stop and wait for your answer, but nothing enforces it.',
    reject:
      !back || back === 'end'
        ? 'say so. The workflow then ends.'
        : `say what to change. Copilot then goes to step ${back.number}.`,
  };
}

/** What to check at each gate, how strong it is, and how to go back. */
function approvals(plan: StepsPlan) {
  const gates = plan.steps.filter((step) => step.type === 'gate');
  const [only] = gates;
  if (!only) return blocks('## 4. Approvals', 'This workflow has no approval gates.');
  const about = (gate: GateStep) => {
    const { strength, reject } =
      plan.flow.mode === 'guided' ? guidedApproval(plan, gate) : chatApproval(gate);
    const limit = exitOf(gate, 'rejected')?.limit;
    return blocks(
      `Strength: **${gate.node.strength === 'strict' ? 'Strict' : 'Ask'}**. ${strength}`,
      gate.node.checklist.length > 0 &&
        blocks('Check that:', bullets(gate.node.checklist.map(oneLine))),
      `To reject, ${reject}${limit ? ` After ${limit} rejection${limit === 1 ? '' : 's'}, rewrite the request.` : ''}`,
    );
  };
  if (gates.length === 1) {
    return blocks(`## 4. Approval: ${oneLine(only.node.title)}`, about(only));
  }
  return blocks(
    '## 4. Approvals',
    ...gates.flatMap((gate) => [`### ${oneLine(gate.node.title)}`, about(gate)]),
  );
}

function runSection(project: Project, plan: Plan) {
  const prompts = optionalPrompts(project, plan);
  if (plan.type === 'steps') {
    return blocks(
      '## 3. Run the workflow',
      plan.flow.mode === 'guided' ? guidedSection(plan, prompts) : commandSection(plan, prompts),
      approvals(plan),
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
    filesSection(project, plan, files),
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
