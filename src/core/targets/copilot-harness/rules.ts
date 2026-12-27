import type { Plan } from '../../compile/plan.ts';
import type { Project } from '../../model/project.ts';
import type { OutputFile, Problem } from '../../problems.ts';
import { agentBody, guidedPlaces, inlineTool } from './agents.ts';

const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;
const MAX_AGENT_TEXT = 30_000;

/** Rules that come from Copilot's own limits. See docs/04-copilot-target-spec.md. */
export function targetRules(project: Project, plan: Plan, files: OutputFile[]): Problem[] {
  const problems: Problem[] = [];
  const error = (id: string, message: string, itemId?: string) =>
    problems.push({ id, level: 'error', message, ...(itemId && { itemId }) });

  const seen = new Map<string, string>();
  for (const { path } of files) {
    const key = path.toLowerCase();
    const other = seen.get(key);
    if (other) error('V02', `Two items would create the same file: ${other} and ${path}.`);
    seen.set(key, path);
  }

  const flow = project.flows[0];
  const skills = [
    ...project.skills.map((skill) => ({ ...skill, label: `"${skill.title}"` })),
    ...(flow?.mode === 'command' && plan.type !== 'none'
      ? [{ ...flow, label: `Workflow "${flow.name}"` }]
      : []),
  ];
  for (const { id, slug, description, label } of skills) {
    if (!/^[a-z0-9-]+$/.test(slug) || slug.length > MAX_NAME) {
      error(
        'V03',
        `${label} has the command name "${slug}". Use only lowercase letters, numbers and hyphens, at most ${MAX_NAME}.`,
        id,
      );
    }
    if (!description.trim()) error('V04', `${label} needs a description.`, id);
    if (description.trim().length > MAX_DESCRIPTION) {
      error('V04', `${label} has a description over ${MAX_DESCRIPTION} characters.`, id);
    }
  }

  for (const agent of project.agents) {
    const size = agentBody(project, agent, plan).length;
    if (size > MAX_AGENT_TEXT) {
      error(
        'V20',
        `Agent "${agent.name}" has ${size} characters of text, including what is attached. The limit is ${MAX_AGENT_TEXT}.`,
        agent.id,
      );
    }
  }

  const later = (message: string, itemId?: string) =>
    problems.push({ id: 'LATER', level: 'warning', message, ...(itemId && { itemId }) });
  if (plan.type === 'unsupported') {
    later(`The workflow was left out: ${plan.reason} cannot be exported yet.`, plan.flow.id);
  }
  if (project.target.handoff === 'tool') {
    later('Handoff buttons cannot be exported yet. Agents name the next agent in text instead.');
  }
  if (project.target.includeMcpJson) later('MCP server settings cannot be exported yet.');

  for (const { step, follow } of guidedPlaces(plan)) {
    for (const inline of follow) {
      if (inline.type !== 'mcp') continue;
      const { server, node } = inline;
      const enabled = step.agent.mcp.some(
        (entry) =>
          entry.serverId === server.id && (entry.tools === '*' || entry.tools.includes(node.tool)),
      );
      if (!enabled) {
        problems.push({
          id: 'MCP',
          level: 'warning',
          message: `Agent "${step.agent.name}" is asked to use ${inlineTool(server.name, node.tool)}, but that tool is not enabled for it.`,
          itemId: step.agent.id,
        });
      }
    }
  }
  return problems;
}
