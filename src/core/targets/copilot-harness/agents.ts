import { protectedAgents } from '../../compile/gates.ts';
import { blocks, bullets, code, numbered, oneLine, section } from '../../compile/markdown.ts';
import {
  type AgentStep,
  byId,
  type Exit,
  type GateStep,
  type InlineStep,
  nextOf,
  type Plan,
  type Step,
  type StepsPlan,
} from '../../compile/plan.ts';
import type { Agent, Project } from '../../model/project.ts';
import { withFrontmatter } from './frontmatter.ts';
import {
  afterRejections,
  askForVariables,
  choiceText,
  exitOf,
  gateText,
  headingOf,
  inlineTool,
  inlineWork,
  isChoice,
  isInline,
  NOWHERE,
  type Way,
} from './steps.ts';
import { builtInTools, HANDOFF_TOOL } from './tools.ts';

function toolNames(project: Project, agent: Agent) {
  const builtIn = builtInTools
    .map((tool) => tool.name)
    .filter((name) => agent.tools.includes(name));
  const mcp = agent.mcp.flatMap(({ serverId, tools }) => {
    const { name } = byId(project.mcpServers, serverId);
    return tools === '*' ? [`${name}/*`] : tools.map((tool) => inlineTool(name, tool));
  });
  return [...builtIn, ...new Set(mcp)];
}

/** What the user sends to start a step. The first step starts with the user's own request. */
export const messageFor = (step: AgentStep, first = false) =>
  oneLine(step.node.sendMessage || step.node.task) ||
  (first ? 'Your request' : 'Continue with the Handover above.');

/** What one agent does in a Guided workflow: its own step, and the steps up to the next agent. */
export type Place = {
  step: AgentStep;
  /** Steps that always follow the task. */
  follow: InlineStep[];
  /** What comes after them: another agent, the end, or steps that choose. */
  after: AgentStep | 'end' | Step[];
};

/** The steps from one step up to the next agents, in reading order. */
function carried(plan: StepsPlan, from: Step): Step[] {
  const found = new Set<Step>();
  const visit = (step: Exit['to']) => {
    if (!step || step === 'end' || step.type === 'agent' || found.has(step)) return;
    found.add(step);
    for (const exit of step.exits) visit(exit.to);
  };
  visit(from);
  return plan.steps.filter((step) => found.has(step));
}

/** Splits a Guided workflow at its agents. Steps without an agent belong to the agent before them. */
export function guidedPlaces(plan: Plan): Place[] {
  if (plan.type !== 'steps' || plan.flow.mode !== 'guided') return [];
  return plan.steps.flatMap((step): Place[] => {
    if (step.type !== 'agent') return [];
    const follow: InlineStep[] = [];
    let next = nextOf(step);
    while (next && next !== 'end' && isInline(next)) {
      if (follow.includes(next)) break;
      follow.push(next);
      next = nextOf(next);
    }
    if (!next || next === 'end') return [{ step, follow, after: 'end' }];
    return [{ step, follow, after: next.type === 'agent' ? next : carried(plan, next) }];
  });
}

const HANDOVER = 'Give the result under the heading "Handover".';
const completed = ({ node }: AgentStep) =>
  oneLine(`The workflow is complete. ${node.closing ?? ''}`);
const select = (next: AgentStep) =>
  `select the **${next.agent.name}** agent and send: ${code(messageFor(next))}`;
const sayWhat = (next: AgentStep) =>
  `select the **${next.agent.name}** agent and say what to change.`;

/** One choice of the experimental handoff tool. */
const button = (label: string, next: AgentStep) =>
  `\`label\`: ${code(label)}, \`agent\`: ${code(next.agent.name)}, \`prompt\`: ${code(messageFor(next))}`;
const offer = `Offer the next step with the \`${HANDOFF_TOOL}\` tool. Give it one entry in \`handoffs\``;
const continueWith = (next: AgentStep) => `Continue with ${next.agent.name}`;

const isGateOnly = (after: Place['after']): after is [GateStep] =>
  Array.isArray(after) && after.length === 1 && after[0]?.type === 'gate';

/** The most common approval: the user goes on to another agent, or back to one. */
function approvalEnding(step: AgentStep, gate: GateStep, buttons: boolean) {
  const { title, checklist } = gate.node;
  const approved = exitOf(gate, 'approved')?.to;
  const rejected = exitOf(gate, 'rejected');
  const next = approved && approved !== 'end' && approved.type === 'agent' ? approved : null;
  const back = rejected?.to;
  const yes = next ? `To approve, ${select(next)}` : `To approve, say so. ${completed(step)}`;
  const no =
    back && back !== 'end' && back.type === 'agent'
      ? back === step
        ? `To reject, stay with **${step.agent.name}** and say what to change.`
        : rejected?.limit
          ? `To reject, ${sayWhat(back)}`
          : `To reject, ${select(back)}`
      : 'To reject, say so. The workflow then ends.';
  return numbered([
    HANDOVER,
    `Stop. Do not start the next step yourself. The next step needs human approval: **${title}**.`,
    ...(checklist.length > 0
      ? [`Ask the user to check:\n${checklist.map((item) => `   - ${oneLine(item)}`).join('\n')}`]
      : []),
    ...(buttons && next ? [`${offer}: ${button(title, next)}.`] : []),
    `Tell the user: "${yes} ${no}"`,
    ...(rejected?.limit ? [afterRejections(rejected.limit, title)] : []),
  ]);
}

function ending({ step, after }: Place, buttons: boolean) {
  if (after === 'end') return numbered([HANDOVER, `Tell the user: "${completed(step)}"`]);
  if (isGateOnly(after)) return approvalEnding(step, after[0], buttons);
  if (!Array.isArray(after)) {
    return numbered([
      HANDOVER,
      'Stop. Do not start the next step yourself.',
      ...(buttons ? [`${offer}: ${button(continueWith(after), after)}.`] : []),
      `Tell the user: "Next: ${select(after)}"`,
    ]);
  }
  const numberOf = (target: Step) => after.indexOf(target) + 1;
  const way: Way = ({ to, limit }) => {
    if (!to || to === 'end') return `stop. Tell the user: "${completed(step)}"`;
    if (to === step) return 'do your task again, using what you learned';
    if (to.type !== 'agent') return `go to step ${numberOf(to)}`;
    if (limit) return `stop. Tell the user: "Next: ${sayWhat(to)}"`;
    const show = buttons ? `${offer}: ${button(continueWith(to), to)}. ` : '';
    return `stop. ${show}Tell the user: "Next: ${select(to)}"`;
  };
  return blocks(
    `${HANDOVER} Then start at step 1 below and go only where a step sends you. Never start the next agent yourself.`,
    ...after.flatMap((item) => {
      // The steps of a sub-flow are already joined to the rest.
      if (item.type === 'agent' || item.type === 'subflow') return [];
      const heading = `## ${headingOf(item, String(numberOf(item)))}`;
      if (isChoice(item)) return [heading, choiceText(item, way)];
      if (item.type === 'gate') return [heading, gateText(item, way)];
      const work = inlineWork(item);
      return [heading, askForVariables(work), work, `Then ${way(item.exits[0] ?? NOWHERE)}.`];
    }),
  );
}

/** Whether an agent hands over to another one, so handoff buttons are useful. */
function handsOver({ after }: Place) {
  if (after === 'end') return false;
  if (!Array.isArray(after)) return true;
  return after.some((step) =>
    step.exits.some(({ to, limit }) => !limit && to && to !== 'end' && to.type === 'agent'),
  );
}

const placeOf = (plan: Plan, agent: Agent) =>
  guidedPlaces(plan).find(({ step }) => step.agent.id === agent.id);

export function agentBody(project: Project, agent: Agent, plan: Plan) {
  const attached = agent.skillIds.map((id) => byId(project.skills, id));
  const prompts = attached.filter((skill) => skill.kind === 'prompt');
  const skills = attached.filter((skill) => skill.kind === 'skill');
  const place = placeOf(plan, agent);
  return blocks(
    section('# Role', agent.role),
    section('# Boundaries', agent.boundaries),
    section(
      '# Instructions',
      blocks(
        ...agent.instructionIds.map((id) => {
          const instruction = byId(project.instructions, id);
          return section(`## ${instruction.title}`, instruction.body);
        }),
      ),
    ),
    section(
      '# Prompts',
      blocks(
        ...prompts.map((prompt) =>
          section(`## ${prompt.title}`, blocks(askForVariables(prompt.body), prompt.body)),
        ),
      ),
    ),
    skills.length > 0 &&
      section(
        '# Skills',
        blocks(
          'Use these skills when they apply:',
          bullets(
            skills.map(({ slug, description }) =>
              description.trim() ? `${code(slug)}: ${oneLine(description)}` : code(slug),
            ),
          ),
        ),
      ),
    place &&
      section(
        '# Task',
        blocks(
          place.step.node.task,
          ...place.follow.map((step) => {
            const work = inlineWork(step);
            return section(`## Then: ${step.title}`, blocks(askForVariables(work), work));
          }),
        ),
      ),
    section('# Output format', agent.outputFormat),
    place && section('# When you finish', ending(place, project.target.handoff === 'tool')),
  );
}

export function renderAgent(project: Project, agent: Agent, plan: Plan) {
  const skills = agent.skillIds
    .map((id) => byId(project.skills, id))
    .filter((skill) => skill.kind === 'skill')
    .map((skill) => skill.slug);
  const place = placeOf(plan, agent);
  const buttons = project.target.handoff === 'tool' && place && handsOver(place);
  const isProtected =
    plan.type === 'steps' && plan.flow.mode === 'guided' && protectedAgents(plan).has(agent.id);
  return withFrontmatter(
    {
      name: agent.name,
      description: agent.description.trim(),
      tools: [...toolNames(project, agent), ...(buttons ? [HANDOFF_TOOL] : [])],
      model: agent.model || undefined,
      skills: skills.length > 0 ? skills : undefined,
      // After a Strict gate only the user can start an agent.
      'disable-model-invocation': isProtected || undefined,
    },
    agentBody(project, agent, plan),
  );
}
