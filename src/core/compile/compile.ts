import type { Project } from '../model/project.ts';
import type { OutputFile, Problem } from '../problems.ts';
import { copilotHarness } from '../targets/copilot-harness/index.ts';
import type { RunStep, Target } from '../targets/target.ts';
import { projectRules } from '../validate/rules.ts';
import type { LinkedFile } from './linked.ts';
import { planWorkflow } from './plan.ts';

const targets: Record<Project['target']['profile'], Target> = { 'copilot-harness': copilotHarness };

/** How a project runs at work, in the words of the tool its files are for. */
export const explainFor = (project: Project) => targets[project.target.profile].explain;

export type CompileResult = {
  /** Empty when there is an error. */
  files: OutputFile[];
  problems: Problem[];
  /** The same files with their links to the canvas, also while an error blocks export. */
  preview: LinkedFile[];
  /** What to do at work, in the order of the run guide. */
  steps: RunStep[];
};

/** The same project always gives the same files, byte for byte. */
export function compile(project: Project): CompileResult {
  const target = targets[project.target.profile];
  const plan = planWorkflow(project);
  const preview = target.render(project, plan);
  const problems = [...projectRules(project, plan), ...target.rules(project, plan, preview)];
  const blocked = problems.some((problem) => problem.level === 'error');
  const files = preview.map(({ path, content }) => ({ path, content }));
  return {
    files: blocked ? [] : files,
    problems,
    preview,
    steps: target.steps(project, plan),
  };
}
