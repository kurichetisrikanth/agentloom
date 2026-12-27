import { strictGates } from '../../compile/gates.ts';
import { type LinkedFile, partSizes, sourceOf } from '../../compile/linked.ts';
import { list, placeholders, variables } from '../../compile/markdown.ts';
import { itemName } from '../../compile/names.ts';
import type { Plan } from '../../compile/plan.ts';
import { DEFAULT_AGENT_SIZE, MAX_AGENT_TEXT, type Project } from '../../model/project.ts';
import type { FixName, Problem } from '../../problems.ts';
import { agentBody, missingTools } from './agents.ts';
import { coordinatorBody, coordinatorName } from './coordinator.ts';
import { newServers } from './mcp.ts';
import { commandNameProblem } from './names.ts';
import { paths } from './paths.ts';
import { placeholdersIn } from './run-guide.ts';
import { inlineTool } from './steps.ts';
import { HANDOFF_SETTING } from './tools.ts';

const MAX_DESCRIPTION = 1024;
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

const isAgentFile = ({ path }: LinkedFile) => path.startsWith(paths.agentsFolder);

/** Rules that come from Copilot's own limits. See docs/04-copilot-target-spec.md. */
export function targetRules(project: Project, plan: Plan, files: LinkedFile[]): Problem[] {
  const problems: Problem[] = [];
  const error = (id: string, message: string, itemId?: string, fixes?: FixName[]) =>
    problems.push({
      id,
      level: 'error',
      message,
      ...(itemId && { itemId }),
      ...(itemId && fixes && { fixes }),
    });

  const seen = new Map<string, string>();
  for (const { path, owner } of files) {
    const key = path.toLowerCase();
    const other = seen.get(key);
    if (other) {
      error(
        'V02',
        `Two items would create the same file: ${other} and ${path}. Give one of them another name.`,
        owner?.id,
        ['file-name'],
      );
    }
    seen.set(key, path);
  }

  const servers = project.target.includeMcpJson ? newServers(project) : [];
  servers.forEach((server, i) => {
    const same = (name: string) => name.toLowerCase() === server.name.toLowerCase();
    if (servers.slice(0, i).some((other) => same(other.name))) {
      error(
        'V02',
        `Two MCP servers have the name "${server.name}" in ${paths.mcp}. Rename one of them.`,
        server.id,
      );
    }
  });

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
    const isExisting = 'existing' in skill && skill.existing;
    if (nameProblem) {
      error(
        'V03',
        `${label} has the command name "${slug}". ${nameProblem}`,
        id,
        // Only the user knows the name of something that exists at work.
        isExisting ? undefined : ['file-name'],
      );
    }
    // Nothing is written for a skill that exists at work, so only its name matters.
    if (isExisting) continue;
    if (!description.trim()) {
      error('V04', `${label} needs a description. Say what it does and when to use it.`, id);
    }
    if (description.trim().length > MAX_DESCRIPTION) {
      error(
        'V04',
        `${label} has a description over ${MAX_DESCRIPTION} characters. Shorten it.`,
        id,
      );
    }
  }

  const texts = project.agents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    body: agentBody(project, agent, plan).text,
  }));
  if (plan.type === 'steps' && plan.flow.mode === 'coordinated') {
    const { flow: workflow } = plan;
    texts.push({
      id: workflow.id,
      name: coordinatorName(workflow),
      body: coordinatorBody(plan).text,
    });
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
        `Agent "${agent.name}" has ${size} characters of text, including what is attached. The limit is ${MAX_AGENT_TEXT}. Shorten it, or move part of it to a skill.`,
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

  const sizeLimit = project.target.agentSizeLimit ?? DEFAULT_AGENT_SIZE;
  for (const file of files) {
    const { content, owner } = file;
    const agent = texts.find(({ id }) => id === owner?.id);
    if (!agent || !owner || !isAgentFile(file)) continue;
    if (content.length <= sizeLimit || agent.body.length > MAX_AGENT_TEXT) continue;
    const largest = partSizes(file).find(({ at }) => at && at.id !== owner.id);
    const part = largest?.at
      ? ` The largest attached or added part is "${itemName(project, largest.at)}" with ${largest.size}.`
      : '';
    problems.push({
      id: 'V12',
      level: 'warning',
      message: `The file of agent "${agent.name}" has ${content.length} characters, more than your limit of ${sizeLimit}.${part} Shorten it, or move part of it to a skill.`,
      itemId: owner.id,
    });
  }

  for (const { name, paths: inFiles } of placeholdersIn(files)) {
    const file = files.find(({ path }) => path === inFiles[0]);
    const line = file?.content.split('\n').findIndex((text) => placeholders(text).includes(name));
    const at = file && line !== undefined ? sourceOf(file, line) : undefined;
    problems.push({
      id: 'V13',
      level: 'warning',
      message: `Fill in {{${name}}} at work, in ${list(inFiles)}. Or replace it here.`,
      ...(at && { itemId: at.id }),
    });
  }

  if (project.target.handoff === 'tool' && plan.type === 'steps' && plan.flow.mode === 'guided') {
    problems.push({
      id: 'V14',
      level: 'warning',
      message: `Handoff buttons are experimental and need the setting ${HANDOFF_SETTING}. Agents also name the next agent in text.`,
      itemId: plan.flow.id,
      fixes: ['text-handoff'],
    });
  }

  // Before a Strict gate an MCP tool is not allowed, so enabling it would only swap the problem.
  const canEnable = plan.type === 'steps' && strictGates(plan).length === 0;
  for (const { agent, server, tool } of missingTools(plan)) {
    problems.push({
      id: 'V24',
      level: 'warning',
      message: `Agent "${agent.name}" is asked to use ${inlineTool(server.name, tool)}, but that tool is not enabled for it. Enable it in the Tools tab of the agent.`,
      itemId: agent.id,
      ...(canEnable && { fixes: ['enable-tools'] }),
    });
  }
  return problems;
}
