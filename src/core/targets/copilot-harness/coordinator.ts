import { fileOf, join } from '../../compile/linked.ts';
import { bullets, clean, list, section } from '../../compile/markdown.ts';
import type { StepsPlan } from '../../compile/plan.ts';
import type { Flow } from '../../model/project.ts';
import { frontmatter } from './frontmatter.ts';
import { paths } from './paths.ts';
import { FOLLOW, workflowText } from './skills.ts';
import { inlineTool } from './steps.ts';

export const coordinatorSlug = (flow: Flow) => `${flow.slug}-coordinator`;
export const coordinatorName = (flow: Flow) => `${flow.name} coordinator`;

export function coordinatorBody(plan: StepsPlan) {
  const { flow, steps } = plan;
  const agents = new Set(
    steps.flatMap((step) => (step.type === 'agent' ? [`**${step.agent.name}**`] : [])),
  );
  return join(
    section(
      '# Role',
      `You coordinate the workflow **${flow.name}**. You start agents as subagents, pass results from one to the next, and stop whenever a step needs the user.`,
    ),
    section(
      '# Boundaries',
      bullets([
        // No field limits which agents it can start, so the text has to.
        agents.size > 0
          ? `Start only these agents: ${list([...agents])}. Never start a general-purpose agent.`
          : 'Do not start any agent.',
        "Do not do an agent's work yourself, even if the agent fails.",
        'Never answer or approve for the user.',
      ]),
    ),
    section('# Rules for this workflow', flow.intro),
    '# Workflow',
    clean(FOLLOW),
    workflowText(plan),
  );
}

/** It does the steps without an agent itself, so it gets the MCP tools they use. */
export function coordinatorTools({ steps }: StepsPlan) {
  const mcp = steps.flatMap((step) =>
    step.type === 'mcp' ? [inlineTool(step.server.name, step.node.tool)] : [],
  );
  return ['read', 'search', 'agent', 'todo', ...new Set(mcp)];
}

export function renderCoordinator(plan: StepsPlan) {
  const { flow, steps } = plan;
  const skills = steps.flatMap((step) =>
    step.type === 'skill' && step.skill.kind === 'skill' ? [step.skill.slug] : [],
  );
  return fileOf(
    paths.agent(coordinatorSlug(flow)),
    frontmatter({
      name: coordinatorName(flow),
      description: flow.description.trim(),
      tools: coordinatorTools(plan),
      skills: skills.length > 0 ? [...new Set(skills)] : undefined,
      'disable-model-invocation': true,
    }),
    coordinatorBody(plan),
    '\n',
    { list: 'flows', id: flow.id },
  );
}
