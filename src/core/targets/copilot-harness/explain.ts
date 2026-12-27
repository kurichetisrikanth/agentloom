import { clean, oneLine } from '../../compile/markdown.ts';
import type { AgentStep, Plan, Step, StepsPlan } from '../../compile/plan.ts';
import type { Agent, Project } from '../../model/project.ts';
import type { Access, Explain, Stand, Stop, Worker } from '../target.ts';
import { toolNames } from './agents.ts';
import { coordinatorName, coordinatorTools } from './coordinator.ts';
import { approvalOf, chatStart, chatWork, guidedWork } from './run-steps.ts';
import { inlineWork, isInline } from './steps.ts';

const CHAT = 'Your Copilot chat';
const plain = (text: string) => text.replace(/\*\*/g, '');

/** What to send to an agent that the workflow comes back to. The same as its file says. */
function again(plan: StepsPlan, { step, from, by, agent }: Stand & { step: AgentStep }) {
  if (!from || !by) return null;
  const { select: _, send: __, note: ___, ...rest } = guidedWork(plan, step) ?? {};
  const { name } = step.agent;
  const rejected = by.kind === 'rejected';
  if (agent === step && by.to === step) {
    return rejected
      ? { ...rest, note: `Stay with ${name} and say what to change.` }
      : { ...rest, note: `Nothing to send. ${name} does its task again, using what it learned.` };
  }
  return by.limit ? { ...rest, select: name, note: 'Say what to change.' } : null;
}

function guidedStop(project: Project, plan: StepsPlan, stand: Stand): Stop {
  const { step, agent } = stand;
  if (step.type === 'agent') {
    const who = { active: step.agent.name, tools: toolNames(project, step.agent) };
    const work = again(plan, { ...stand, step }) ?? guidedWork(plan, step);
    return { ...who, ...work, ...(step.node.task.trim() && { task: clean(step.node.task) }) };
  }
  const who = agent
    ? { active: agent.agent.name, tools: toolNames(project, agent.agent) }
    : { active: CHAT, tools: null };
  if (isInline(step)) {
    return {
      ...who,
      note: `Nothing to send. ${who.active} does this in the same answer.`,
      ...(inlineWork(step) && { task: inlineWork(step) }),
      ...(step.node.expect && { expect: step.node.expect }),
    };
  }
  return { ...who, ...guidedWork(plan, step) };
}

function chatStop(project: Project, plan: StepsPlan, step: Step): Stop {
  const work = chatWork(plan, step);
  if (step.type === 'agent') {
    return {
      active: step.agent.name,
      tools: toolNames(project, step.agent),
      note: 'Nothing to send. It is started for you, as a subagent.',
      ...(step.node.task.trim() && { task: clean(step.node.task) }),
      ...work,
    };
  }
  const { flow } = plan;
  const who =
    flow.mode === 'coordinated'
      ? { active: coordinatorName(flow), tools: coordinatorTools(plan) }
      : { active: CHAT, tools: null };
  const task = isInline(step) ? inlineWork(step) : '';
  return {
    ...who,
    ...(isInline(step) && { note: 'Nothing to send.' }),
    ...(task && { task }),
    ...work,
  };
}

/** What a list of tool names allows. Names the app does not know could do anything. */
function access(names: string[], unknown: string[]) {
  const has = (...tools: string[]) => tools.some((tool) => names.includes(tool));
  const runs = has('execute');
  const servers = names
    .filter((name) => name.includes('/'))
    .map((name) => name.split('/')[0] ?? '');
  const or = (yes: boolean): Access =>
    yes ? 'yes' : unknown.length > 0 ? 'unknown' : runs ? 'commands' : 'no';
  const places = [...(has('web') ? ['web pages'] : []), ...new Set(servers)];
  return {
    read: or(has('read', 'search')),
    change: or(has('edit')),
    run: or(runs),
    outside: or(places.length > 0),
    places,
    startsAgents: has('agent'),
  };
}

function workerOf(project: Project, agent: Agent): Worker {
  const tools = toolNames(project, agent);
  const unknown = [
    ...(agent.otherTools ?? []),
    ...(agent.extra?.['mcp-servers'] ? ['its own MCP servers'] : []),
  ];
  // Unknown names can contain a slash too, but they do not say where they reach.
  const known = tools.filter((name) => !agent.otherTools?.includes(name));
  return {
    agentId: agent.id,
    name: agent.name,
    tools,
    ...access(known, unknown),
    notes:
      unknown.length > 0 ? [`AgentLoom does not know what these do: ${unknown.join(', ')}.`] : [],
  };
}

const chatWorker: Worker = {
  name: CHAT,
  tools: null,
  read: 'unknown',
  change: 'unknown',
  run: 'unknown',
  outside: 'unknown',
  places: [],
  startsAgents: true,
  notes: ['It follows the steps with the tools that are turned on in your chat.'],
};

function workers(project: Project, plan: Plan): Worker[] {
  const agents = project.agents.map((agent) => workerOf(project, agent));
  if (plan.type === 'none' || plan.flow.mode === 'guided') return agents;
  if (plan.flow.mode === 'command') return [chatWorker, ...agents];
  const tools = coordinatorTools(plan);
  const coordinator: Worker = {
    name: coordinatorName(plan.flow),
    tools,
    ...access(tools, []),
    notes: ['It follows the steps and starts the other agents.'],
  };
  return [coordinator, ...agents];
}

export const explain: Explain = {
  start: (plan) =>
    plan.flow.mode === 'guided'
      ? {
          title: 'Start the workflow',
          note: 'Start a new chat with Copilot as the session target. Use the same chat for every step.',
        }
      : chatStart(plan),
  stop: (project, plan, stand) =>
    plan.flow.mode === 'guided'
      ? guidedStop(project, plan, stand)
      : chatStop(project, plan, stand.step),
  end: (plan, agent) =>
    oneLine(
      `The workflow is complete. ${(plan.flow.mode === 'guided' && plain(agent?.node.closing ?? '')) || ''}`,
    ),
  workers,
  approval: approvalOf,
};
