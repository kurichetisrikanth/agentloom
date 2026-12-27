import { explainFor } from '../compile/compile.ts';
import { clean, list, oneLine, variables } from '../compile/markdown.ts';
import { byId, type Exit, planWorkflow, type Step, type StepsPlan } from '../compile/plan.ts';
import type { Agent, Project } from '../model/project.ts';
import type { Access, Explain, Worker } from '../targets/target.ts';
import { hideSecrets } from '../validate/secrets.ts';
import { drawFlow } from './diagram.ts';
import { html, type Markup } from './markup.ts';

export type OverviewOptions = {
  /** Roles, tasks, instructions, prompts and skills in full. Without it, only names and summaries. */
  texts: boolean;
  /** Shows long texts at once. On paper and in a picture nothing can be opened. */
  unfolded?: boolean;
  /** How many problems stop this workflow from being exported. */
  errors?: number;
};

const isId = (key: string) => /^(?:id|from|to|type)$|Ids?$/.test(key);

/** The same project with everything hidden that looks like a secret, and how many texts had one. */
export function withoutSecrets(project: Project): { project: Project; hidden: number } {
  let hidden = 0;
  const copy = (value: unknown): unknown => {
    if (typeof value === 'string') {
      const text = hideSecrets(value);
      if (text !== value) hidden++;
      return text;
    }
    if (Array.isArray(value)) return value.map(copy);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, isId(key) ? inner : copy(inner)]),
    );
  };
  // Settings of servers and unknown fields are never shown, so they are not counted.
  const shown: Project = {
    ...project,
    mcpServers: project.mcpServers.map(({ id, name }) => ({
      id,
      name,
      connection: { type: 'existing' },
    })),
    agents: project.agents.map((agent) => ({
      ...agent,
      ...(agent.extra && {
        extra: Object.fromEntries(Object.keys(agent.extra).map((name) => [name, true])),
      }),
    })),
  };
  return { project: copy(shown) as Project, hidden };
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const counted = (steps: Step[], type: Step['type'], one: string) => {
  const n = steps.filter((step) => step.type === type).length;
  return n > 0 ? [count(n, one)] : [];
};

const abilities = {
  change: 'change files',
  run: 'run commands',
  outside: 'reach outside the project',
} as const;
type Ability = keyof typeof abilities;

/** "Only Implementer can change files and run commands." The same answer is given only once. */
export function abilityTexts(workers: Pick<Worker, 'name' | Ability>[]): string[] {
  const groups = new Map<string, { can: string[]; maybe: string[]; words: string[] }>();
  for (const ability of ['change', 'run', 'outside'] as const) {
    const having = (...levels: Access[]) =>
      workers.filter((worker) => levels.includes(worker[ability])).map(({ name }) => name);
    const can = having('yes', 'commands');
    const maybe = having('unknown');
    const key = JSON.stringify([can, maybe]);
    const group = groups.get(key) ?? { can, maybe, words: [] };
    group.words.push(abilities[ability]);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ can, maybe, words }) => {
    if (can.length + maybe.length === 0) return `No agent can ${list(words, 'or')}.`;
    const only = maybe.length === 0 && can.length < workers.length ? 'Only ' : '';
    const sure = can.length > 0 ? `${only}${list(can)} can ${list(words)}.` : '';
    const unsure =
      maybe.length > 0
        ? `${list(maybe)} may be able to ${list(words)}, depending on the tools.`
        : '';
    return `${sure} ${unsure}`.trim();
  });
}

/** The workflow in a few plain sentences. */
export function summaryOf(plan: StepsPlan, workers: Worker[], explain: Explain): string[] {
  const { steps } = plan;
  const agents = new Set(steps.flatMap((step) => (step.type === 'agent' ? [step.agent] : [])));
  const others = [
    ...counted(steps, 'decision', 'decision'),
    ...counted(steps, 'ask', 'question'),
    ...counted(steps, 'subflow', 'sub-flow'),
  ];
  const work = steps.filter(({ type }) => ['agent', 'prompt', 'skill', 'mcp'].includes(type));
  const gates = steps.filter(({ type }) => type === 'gate');
  return [
    explain.how(plan),
    `It has ${list([count(agents.size, 'agent'), count(work.length, 'step with work', 'steps with work'), ...others])}.`,
    gates.length > 0
      ? `It asks for approval ${gates.length === 1 ? 'once' : count(gates.length, 'time')}: ${list(gates.map(({ title }) => oneLine(title)))}.`
      : 'It never waits for approval.',
    ...abilityTexts(workers),
  ];
}

const kinds: Record<Step['type'], string> = {
  agent: 'Agent',
  prompt: 'Prompt',
  skill: 'Skill',
  mcp: 'MCP tool',
  decision: 'Decision',
  ask: 'Question',
  gate: 'Approval',
  subflow: 'Sub-flow',
};

/** Where a way leads, such as "3. Implementer". */
export const targetName = (to: Exit['to']) =>
  to === 'end' ? 'End' : to ? `${to.number}. ${oneLine(to.title)}` : 'Not connected yet';

/** The same, in a sentence. */
const goes = (to: Exit['to']) =>
  to === 'end' ? 'the workflow ends' : to ? `go to ${targetName(to)}` : 'not connected yet';

const long = (title: string, text: string | undefined, { unfolded }: OverviewOptions) =>
  !!text?.trim() &&
  html`<details${unfolded && html` open="open"`}><summary>${title}</summary><p class="text">${clean(text)}</p></details>`;

function taskOf(step: Step) {
  if (step.type === 'agent' || step.type === 'mcp') return step.node.task;
  if (step.type === 'prompt') return step.node.text;
  return step.type === 'skill' ? step.node.task : undefined;
}

function stepItem(step: Step, next: Step | undefined, options: OverviewOptions) {
  const isChoice = step.type === 'decision' || step.type === 'ask' || step.type === 'gate';
  const [only] = step.exits;
  const about =
    step.type === 'agent'
      ? step.agent.description
      : step.type === 'skill'
        ? step.skill.description
        : step.type === 'subflow'
          ? step.flow.description
          : '';
  const ways = step.exits.map(
    (exit) =>
      html`<li><strong>${exit.name || 'No name'}</strong>${exit.condition && `, ${oneLine(exit.condition)}`}: <span>${goes(exit.to)}</span>${exit.limit && html` <small>at most ${count(exit.limit, 'time')}</small>`}</li>`,
  );
  // The next step is the next one in the list, so only jumps are worth saying.
  const jump = !isChoice && only && step.type !== 'subflow' && only.to !== next;
  return html`<li class="step ${step.type}${step.part && ' inside'}"><span class="number">${step.number}</span><div><p class="kind">${kinds[step.type]}</p><h3>${oneLine(step.title)}</h3>${step.type === 'agent' && oneLine(step.title) !== oneLine(step.agent.name) && html`<p>Done by ${step.agent.name}</p>`}${about.trim() && html`<p class="muted">${about.trim()}</p>`}${options.texts && long('What it is told', taskOf(step), options)}${isChoice && html`<ul class="ways">${ways}</ul>`}${jump && html`<p>Then ${goes(only.to)}</p>`}</div></li>`;
}

const answers: Record<Access, string> = {
  yes: 'Yes',
  no: 'No',
  commands: 'Yes, by commands',
  unknown: 'Maybe',
};

function permissions(workers: Worker[]) {
  const cell = (name: string, access: Access, more = '') =>
    html`<td role="cell" data-label="${name}" class="${access}"><span>${answers[access]}${more && `: ${more}`}</span></td>`;
  const heads = ['Agent', 'Read files', 'Change files', 'Run commands', 'Reach outside'];
  return html`<table role="table"><thead role="rowgroup"><tr role="row">${heads.map((head) => html`<th role="columnheader" scope="col">${head}</th>`)}</tr></thead><tbody role="rowgroup">${workers.map(
    (worker) =>
      html`<tr role="row"><th role="rowheader" scope="row">${worker.name}${worker.notes.map((note) => html`<small>${note}</small>`)}</th>${cell('Read files', worker.read)}${cell('Change files', worker.change)}${cell('Run commands', worker.run)}${cell('Reach outside', worker.outside, list(worker.places))}</tr>`,
  )}</tbody></table>`;
}

function agentItem(project: Project, agent: Agent, tools: string[], options: OverviewOptions) {
  const instructions = agent.instructionIds.map((id) => byId(project.instructions, id));
  const skills = agent.skillIds.map((id) => byId(project.skills, id));
  const row = (name: string, items: string[]) =>
    items.length > 0 && html`<div><dt>${name}</dt><dd>${items.join(', ')}</dd></div>`;
  return html`<li class="card"><h3>${agent.name}</h3>${agent.description.trim() && html`<p class="muted">${agent.description.trim()}</p>`}<dl>${row('Tools', tools.length > 0 ? tools : ['None'])}${row(
    'Instructions',
    instructions.map(({ title }) => title),
  )}${row(
    'Skills and prompts',
    skills.map(({ title }) => title),
  )}${row('Model', agent.model ? [agent.model] : [])}</dl>${
    options.texts && [
      long('Role', agent.role, options),
      long('Boundaries', agent.boundaries, options),
      long('Output format', agent.outputFormat, options),
    ]
  }</li>`;
}

/** Items with a text of their own: instructions, prompts and skills. */
function shared(project: Project, options: OverviewOptions) {
  const about = (scope: Project['instructions'][number]['scope']) =>
    scope.type === 'repository'
      ? 'Instruction for the whole project'
      : scope.type === 'files'
        ? `Instruction for files that match ${scope.applyTo || 'a pattern'}`
        : 'Instruction for the agents that have it';
  const item = (title: string, kind: string, summary: string, text: string) =>
    html`<li class="card"><h3>${title}</h3><p class="muted">${kind}</p>${summary.trim() && html`<p>${summary.trim()}</p>`}${options.texts && long('Text', text, options)}</li>`;
  const items = [
    ...project.instructions.map(({ title, scope, body }) => item(title, about(scope), '', body)),
    ...project.skills.map(({ title, kind, description, body, existing }) =>
      item(
        title,
        `${kind === 'prompt' ? 'Prompt' : 'Skill'}${existing ? ', already set up at work' : ''}`,
        description,
        body,
      ),
    ),
  ];
  return (
    items.length > 0 &&
    html`<section><h2>Instructions, prompts and skills</h2><ul class="cards">${items}</ul></section>`
  );
}

function workflow(project: Project, plan: StepsPlan, explain: Explain, options: OverviewOptions) {
  const { flow, steps } = plan;
  const parts = [...new Set(steps.flatMap(({ part }) => part ?? []))];
  const gates = steps.filter((step) => step.type === 'gate');
  const needed = variables(steps.map((step) => taskOf(step) ?? '').join('\n'));
  const diagram = [flow, ...parts].map((item, i) => {
    const { svg, width } = drawFlow(project, item, `d${i}`);
    return html`${i > 0 && html`<h3>Sub-flow: ${item.name}</h3>`}<div class="diagram" role="region" aria-label="Diagram of ${item.name}" tabindex="0" style="--natural: ${width}px">${svg}</div>`;
  });
  return html`<section><h2>Diagram</h2>${diagram}</section><section><h2>Step by step</h2>${needed.length > 0 && html`<p>You are asked for: ${needed.join(', ')}.</p>`}${options.texts && long('Rules for the whole workflow', flow.intro, options)}<ol class="steps">${steps.map((step, i) => stepItem(step, steps[i + 1], options))}</ol></section><section><h2>Approval points</h2>${
    gates.length === 0
      ? html`<p>Nothing in this workflow waits for approval.</p>`
      : html`<ul class="cards">${gates.map((gate) => {
          const { strength, reject } = explain.approval(plan, gate);
          const { checklist } = gate.node;
          return html`<li class="card gate"><h3>${oneLine(gate.title)} <span class="strength">${gate.node.strength === 'strict' ? 'Strict' : 'Ask'}</span></h3><p>${strength}</p>${checklist.length > 0 && html`<p>Check that:</p><ul>${checklist.map((entry) => html`<li>${entry}</li>`)}</ul>`}<p>To reject, ${reject}</p></li>`;
        })}</ul>`
  }</section>`;
}

/**
 * A page that explains the project to someone who does not have the app. It is well-formed XML too,
 * and holds no links, scripts or anything that is loaded.
 */
export function renderOverview(
  original: Project,
  options: OverviewOptions,
): { title: string; body: string; hidden: number; diagramWidth: number } | null {
  const { project, hidden } = withoutSecrets(original);
  const plan = planWorkflow(project);
  const { agents, instructions, skills, flows } = project;
  if (plan.type === 'none' && agents.length + instructions.length + skills.length === 0)
    return null;
  const explain = explainFor(project);
  const workers = explain.workers(project, plan);
  const isFlow = plan.type === 'steps';
  const title = oneLine(isFlow ? plan.flow.name : project.name);
  const about = isFlow ? plan.flow.description.trim() : '';
  const errors = options.errors ?? 0;
  const body: Markup = html`<header><p class="kind">${isFlow ? 'Workflow overview' : 'Project overview'}</p><h1>${title}</h1>${about && html`<p class="lead">${about}</p>`}${errors > 0 && html`<p class="draft"><strong>Draft.</strong> ${count(errors, 'problem')} must be fixed before this can be used.</p>`}</header>${
    isFlow &&
    html`<section><h2>In short</h2><ul class="short">${summaryOf(plan, workers, explain).map((text) => html`<li>${text}</li>`)}</ul></section>`
  }${isFlow && workflow(project, plan, explain, options)}${
    workers.length > 0 &&
    html`<section><h2>Who can do what</h2>${permissions(workers)}<p class="muted">This follows from the tools each one has. "By commands" means that a terminal command can do it.</p></section>`
  }${
    agents.length > 0 &&
    html`<section><h2>Agents</h2><ul class="cards">${agents.map((agent) =>
      agentItem(
        project,
        agent,
        workers.find(({ agentId }) => agentId === agent.id)?.tools ?? [],
        options,
      ),
    )}</ul></section>`
  }${shared(project, options)}<footer>Made with AgentLoom. This page explains the workflow. It does not run it, and nothing in it makes an AI follow the steps.</footer>`;
  const main = flows[0];
  return {
    title,
    body: body.markup,
    hidden,
    diagramWidth: isFlow && main ? drawFlow(project, main, 'd').width : 0,
  };
}
