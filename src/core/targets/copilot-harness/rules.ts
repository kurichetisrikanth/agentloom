import { list, variables } from '../../compile/markdown.ts';
import type { Plan } from '../../compile/plan.ts';
import type { Project } from '../../model/project.ts';
import type { OutputFile, Problem } from '../../problems.ts';
import { agentBody, guidedPlaces } from './agents.ts';
import { coordinatorBody, coordinatorName } from './coordinator.ts';
import { commandNameProblem } from './names.ts';
import { inlineTool, isInline } from './steps.ts';
import { HANDOFF_SETTING } from './tools.ts';

const MAX_DESCRIPTION = 1024;
const MAX_AGENT_TEXT = 30_000;
/** Copilot replaces these in agent files. They are case-sensitive. */
const RESERVED = new Set([
  'cwd',
  'homedir',
  'configDir',
  'grepToolName',
  'globToolName',
  'shellToolName',
  'shellCommandExamples',
]);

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
  for (const skill of skills) {
    const { id, slug, description, label } = skill;
    const nameProblem = commandNameProblem(slug);
    if (nameProblem) error('V03', `${label} has the command name "${slug}". ${nameProblem}`, id);
    // Nothing is written for a skill that exists at work, so only its name matters.
    if ('existing' in skill && skill.existing) continue;
    if (!description.trim()) error('V04', `${label} needs a description.`, id);
    if (description.trim().length > MAX_DESCRIPTION) {
      error('V04', `${label} has a description over ${MAX_DESCRIPTION} characters.`, id);
    }
  }

  const texts = project.agents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    body: agentBody(project, agent, plan),
  }));
  if (plan.type === 'steps' && plan.flow.mode === 'coordinated') {
    const { flow: workflow } = plan;
    texts.push({ id: workflow.id, name: coordinatorName(workflow), body: coordinatorBody(plan) });
    if (!workflow.description.trim()) {
      error(
        'V01',
        `Workflow "${workflow.name}" needs a description. Its coordinator agent uses it.`,
        workflow.id,
      );
    }
  }
  for (const agent of texts) {
    const { body } = agent;
    const size = body.length;
    if (size > MAX_AGENT_TEXT) {
      error(
        'V20',
        `Agent "${agent.name}" has ${size} characters of text, including what is attached. The limit is ${MAX_AGENT_TEXT}.`,
        agent.id,
      );
    }
    const reserved = variables(body).filter((name) => RESERVED.has(name));
    if (reserved.length > 0) {
      problems.push({
        id: 'V21',
        level: 'warning',
        message: `Agent "${agent.name}" uses ${list(reserved.map((name) => `{{${name}}}`))}, which Copilot fills in itself. Rename them if you meant your own variables.`,
        itemId: agent.id,
      });
    }
  }

  const later = (message: string, itemId?: string) =>
    problems.push({ id: 'LATER', level: 'warning', message, ...(itemId && { itemId }) });
  if (plan.type === 'unsupported') {
    later(`The workflow was left out: ${plan.reason} cannot be exported yet.`, plan.flow.id);
  }
  if (project.target.handoff === 'tool' && plan.type === 'steps' && plan.flow.mode === 'guided') {
    problems.push({
      id: 'V14',
      level: 'warning',
      message: `Handoff buttons are experimental and need the setting ${HANDOFF_SETTING}. Agents also name the next agent in text.`,
    });
  }
  if (project.target.includeMcpJson) later('MCP server settings cannot be exported yet.');

  for (const { step, follow, after } of guidedPlaces(plan)) {
    for (const inline of [...follow, ...(Array.isArray(after) ? after : [])]) {
      if (!isInline(inline) || inline.type !== 'mcp') continue;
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
