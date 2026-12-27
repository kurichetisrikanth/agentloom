import { type CompileResult, compile } from '@/core/compile/compile';
import type { Project } from '@/core/model/project';
import { currentProject, useProject } from './project';

let last: { project: Project; result: CompileResult } | null = null;

/** The files and problems of the open project. Worked out once for each change. */
export function compiled(project = currentProject()): CompileResult {
  if (last?.project !== project) last = { project, result: compile(project) };
  return last.result;
}

export const useCompiled = () => compiled(useProject((s) => s.project));
