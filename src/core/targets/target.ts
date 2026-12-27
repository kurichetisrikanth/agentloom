import type { Plan } from '../compile/plan.ts';
import type { Project } from '../model/project.ts';
import type { OutputFile, Problem } from '../problems.ts';

/** Everything that depends on the tool the files are for. */
export type Target = {
  render: (project: Project, plan: Plan) => OutputFile[];
  rules: (project: Project, plan: Plan, files: OutputFile[]) => Problem[];
};
