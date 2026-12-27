import { strToU8, zipSync } from 'fflate';
import { slugify } from '@/core/edit/names';
import { type ParseResult, parseProject } from '@/core/model/parse';
import type { Project } from '@/core/model/project';
import type { OutputFile } from '@/core/problems';

/** Fields in the order of the schema, so the same project always gives the same text. */
export function projectToText(project: Project) {
  const result = parseProject(project);
  return `${JSON.stringify(result.ok ? result.project : project, null, 2)}\n`;
}

export function projectFromText(text: string): ParseResult {
  try {
    return parseProject(JSON.parse(text));
  } catch {
    return { ok: false, errors: ['This file is not valid JSON.'] };
  }
}

function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const nameOf = (project: Project) => slugify(project.name) || 'project';

export const downloadProject = (project: Project) =>
  download(`${nameOf(project)}.agentloom.json`, projectToText(project), 'application/json');

export const downloadText = (name: string, text: string) =>
  download(name, text, 'text/plain;charset=utf-8');

/** The project itself, as an extra file next to the exported ones. */
export const projectFile = (project: Project): OutputFile => ({
  path: 'agentloom.project.json',
  content: projectToText(project),
});

/** The same files always give the same bytes, so every file gets the same fixed date. */
export const zipFiles = (files: OutputFile[]) =>
  zipSync(Object.fromEntries(files.map(({ path, content }) => [path, strToU8(content)])), {
    mtime: new Date(1980, 0, 1),
  });

export const downloadZip = (project: Project, files: OutputFile[]) =>
  download(`${nameOf(project)}-copilot.zip`, zipFiles(files), 'application/zip');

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
