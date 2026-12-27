import type { LinkedFile } from '../compile/linked.ts';
import type { AgentStep, Exit, GateStep, Plan, Step, StepsPlan } from '../compile/plan.ts';
import type { Project } from '../model/project.ts';
import type { Problem } from '../problems.ts';

/** One thing to do in Copilot after the files are in place. Plain text, without Markdown. */
export type RunStep = {
  title: string;
  /** The agent to select first. */
  select?: string;
  /** Exactly what to type or paste. */
  send?: string;
  /** What to write or do when it cannot be copied. */
  note?: string;
  /** What to check before approving. */
  checklist?: string[];
  expect?: string;
};

/** Where the walkthrough is, and how it got there. */
export type Stand = {
  step: Step;
  /** The step before, and the way that was taken out of it. Null for the first step. */
  from: Step | null;
  by: Exit | null;
  /** The agent that worked last, which is this one if the step has its own. */
  agent: AgentStep | null;
};

/** What happens in one step. Plain text, without Markdown. */
export type Stop = Omit<RunStep, 'title'> & {
  /** Who works in this step. */
  active: string;
  /** Null when it is the user's own chat, which has the tools that are turned on there. */
  tools: string[] | null;
  /** What an agent is told to do, when it starts without the user. */
  task?: string;
  /** What makes sure that an approval is waited for. */
  strength?: string;
};

export type Access = 'yes' | 'no' | 'commands' | 'unknown';
/** What an agent can do, as far as its file says. */
export type Worker = {
  /** The agent of the project. The coordinator and the user's own chat have none. */
  agentId?: string;
  name: string;
  tools: string[] | null;
  /** `commands`: not as a tool, but a terminal command can do it. */
  read: Access;
  change: Access;
  run: Access;
  outside: Access;
  /** Where it reaches outside: "web pages", or the name of an MCP server. */
  places: string[];
  notes: string[];
};

export type Approval = { strength: string; reject: string };

/** What the walkthrough and the overview say about running a workflow. */
export type Explain = {
  /** How the workflow is run, in one or two sentences. */
  how: (plan: StepsPlan) => string;
  /** What the user does before the first step. */
  start: (plan: StepsPlan) => RunStep;
  stop: (project: Project, plan: StepsPlan, stand: Stand) => Stop;
  /** What the user is told at the end, after the agent that worked last. */
  end: (plan: StepsPlan, agent: AgentStep | null) => string;
  /** Everyone who works, and what they can do. */
  workers: (project: Project, plan: Plan) => Worker[];
  approval: (plan: StepsPlan, gate: GateStep) => Approval;
};

/** Everything that depends on the tool the files are for. */
export type Target = {
  render: (project: Project, plan: Plan) => LinkedFile[];
  rules: (project: Project, plan: Plan, files: LinkedFile[]) => Problem[];
  steps: (project: Project, plan: Plan) => RunStep[];
  explain: Explain;
};
