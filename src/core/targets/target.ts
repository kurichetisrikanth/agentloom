import type { LinkedFile } from '../compile/linked.ts';
import type { Plan } from '../compile/plan.ts';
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

/** Everything that depends on the tool the files are for. */
export type Target = {
  render: (project: Project, plan: Plan) => LinkedFile[];
  rules: (project: Project, plan: Plan, files: LinkedFile[]) => Problem[];
  steps: (project: Project, plan: Plan) => RunStep[];
};
