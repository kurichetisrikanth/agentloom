import { blocks, bullets, code, numbered, oneLine, section } from '../../compile/markdown.ts';
import {
  type AgentStep,
  byId,
  type Exit,
  type InlineStep,
  nextOf,
  type Plan,
  type Step,
  type StepsPlan,
} from '../../compile/plan.ts';
import type { Agent, Project } from '../../model/project.ts';
import { withFrontmatter } from './frontmatter.ts';
import {
  askForVariables,
  choiceText,
  headingOf,
  inlineTool,
  inlineWork,
  isChoice,
  type Way,
} from './steps.ts';
import { builtInTools } from './tools.ts';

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
    while (next && next !== 'end' && next.type !== 'agent' && !isChoice(next)) {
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
const nextAgent = (next: AgentStep) =>
  `Next: select the **${next.agent.name}** agent and send: ${code(messageFor(next))}`;

function ending({ step, after }: Place) {
  if (after === 'end') return numbered([HANDOVER, `Tell the user: "${completed(step)}"`]);
  if (!Array.isArray(after)) {
    return numbered([
      HANDOVER,
      'Stop. Do not start the next step yourself.',
      `Tell the user: "${nextAgent(after)}"`,
    ]);
  }
  const numberOf = (target: Step) => after.indexOf(target) + 1;
  const way: Way = ({ to, limit }) => {
    if (!to || to === 'end') return `stop. Tell the user: "${completed(step)}"`;
    if (to === step) return 'do your task again, using what you found';
    if (to.type !== 'agent') return `go to step ${numberOf(to)}`;
    return limit
      ? `stop. Tell the user: "Next: select the **${to.agent.name}** agent and say what to change."`
      : `stop. Tell the user: "${nextAgent(to)}"`;
  };
  return blocks(
    `${HANDOVER} Then start at step 1 below and go only where a step sends you. Never start the next agent yourself.`,
    ...after.flatMap((item) => {
      if (item.type === 'agent') return [];
      const heading = `## ${headingOf(item, String(numberOf(item)))}`;
      if (isChoice(item)) return [heading, choiceText(item, way)];
      const work = inlineWork(item);
      const last = way(item.exits[0] ?? { name: '', otherwise: false, to: 'end' });
      return [heading, askForVariables(work), work, `Then ${last}.`];
    }),
  );
}

export function agentBody(project: Project, agent: Agent, plan: Plan) {
  const attached = agent.skillIds.map((id) => byId(project.skills, id));
  const prompts = attached.filter((skill) => skill.kind === 'prompt');
  const skills = attached.filter((skill) => skill.kind === 'skill');
  const place = guidedPlaces(plan).find(({ step }) => step.agent.id === agent.id);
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
    place && section('# When you finish', ending(place)),
  );
}

export function renderAgent(project: Project, agent: Agent, plan: Plan) {
  const skills = agent.skillIds
    .map((id) => byId(project.skills, id))
    .filter((skill) => skill.kind === 'skill')
    .map((skill) => skill.slug);
  return withFrontmatter(
    {
      name: agent.name,
      description: agent.description.trim(),
      tools: toolNames(project, agent),
      model: agent.model || undefined,
      skills: skills.length > 0 ? skills : undefined,
    },
    agentBody(project, agent, plan),
  );
}
