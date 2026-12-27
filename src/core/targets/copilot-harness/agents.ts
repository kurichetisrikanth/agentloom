import {
  blocks,
  bullets,
  clean,
  code,
  list,
  numbered,
  oneLine,
  section,
  variables,
} from '../../compile/markdown.ts';
import { type AgentStep, byId, type InlineStep, type Plan } from '../../compile/plan.ts';
import type { Agent, Project } from '../../model/project.ts';
import { withFrontmatter } from './frontmatter.ts';
import { builtInTools } from './tools.ts';

export const inlineTool = (server: string, tool: string) => `${server}/${tool}`;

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

/** What the user sends to start a step. The first step starts with the user's own request. */
export const messageFor = (step: AgentStep, first = false) =>
  oneLine(step.node.sendMessage || step.node.task) ||
  (first ? 'Your request' : 'Continue with the Handover above.');

type Place = { step: AgentStep; follow: InlineStep[]; next?: AgentStep };

/** Splits a Guided workflow at its agents. Steps without an agent belong to the agent before them. */
export function guidedPlaces(plan: Plan): Place[] {
  if (plan.type !== 'line' || plan.flow.mode !== 'guided') return [];
  const places: Place[] = [];
  for (const step of plan.steps) {
    const last = places.at(-1);
    if (step.type === 'agent') {
      if (last) last.next = step;
      places.push({ step, follow: [] });
    } else last?.follow.push(step);
  }
  return places;
}

function ending({ step, next }: Place) {
  const result = 'Give the result under the heading "Handover".';
  if (!next) {
    const closing = oneLine(`The workflow is complete. ${step.node.closing ?? ''}`);
    return numbered([result, `Tell the user: "${closing}"`]);
  }
  return numbered([
    result,
    'Stop. Do not start the next step yourself.',
    `Tell the user: "Next: select the **${next.agent.name}** agent and send: ${code(messageFor(next))}"`,
  ]);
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
