import type { Project } from '../model/project.ts';
import type { OutputFile, Problem } from '../problems.ts';
import { copilotHarness } from '../targets/copilot-harness/index.ts';
import type { Target } from '../targets/target.ts';
import { projectRules } from '../validate/rules.ts';
import { planWorkflow } from './plan.ts';

const targets: Record<Project['target']['profile'], Target> = { 'copilot-harness': copilotHarness };

export type CompileResult = {
  /** Empty when there is an error. */
  files: OutputFile[];
  problems: Problem[];
};

/** The same project always gives the same files, byte for byte. */
export function compile(project: Project): CompileResult {
  const target = targets[project.target.profile];
  const plan = planWorkflow(project);
  const files = target.render(project, plan);
  const problems = [...projectRules(project, plan), ...target.rules(project, plan, files)];
  const blocked = problems.some((problem) => problem.level === 'error');
  return { files: blocked ? [] : files, problems };
}
