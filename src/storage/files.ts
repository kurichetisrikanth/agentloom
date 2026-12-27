import { slugify } from '@/core/edit/names';
import { type ParseResult, parseProject } from '@/core/model/parse';
import type { Project } from '@/core/model/project';

export const projectToText = (project: Project) => `${JSON.stringify(project, null, 2)}\n`;

export function projectFromText(text: string): ParseResult {
  try {
    return parseProject(JSON.parse(text));
  } catch {
    return { ok: false, errors: ['This file is not valid JSON.'] };
  }
}

export function downloadProject(project: Project) {
  const url = URL.createObjectURL(new Blob([projectToText(project)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugify(project.name) || 'project'}.agentloom.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lets the user choose a file. Resolves with null if they cancel. */
export function chooseFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => resolve((await input.files?.[0]?.text()) ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
