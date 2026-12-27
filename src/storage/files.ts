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

export function downloadBlob(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const nameOf = (project: Project) => slugify(project.name) || 'project';

export const downloadProject = (project: Project) =>
  downloadBlob(`${nameOf(project)}.agentloom.json`, projectToText(project), 'application/json');

export const downloadText = (name: string, text: string) =>
  downloadBlob(name, text, 'text/plain;charset=utf-8');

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
  downloadBlob(`${nameOf(project)}-copilot.zip`, zipFiles(files), 'application/zip');

/** Lets the user choose files, or a whole folder. Resolves with an empty list if they cancel. */
export function chooseFiles(options: {
  accept?: string;
  folder?: boolean;
  single?: boolean;
}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = !options.single;
    input.accept = options.accept ?? '';
    input.webkitdirectory = !!options.folder;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/** Lets the user choose one project file. Resolves with null if they cancel. */
export async function chooseFile(): Promise<string | null> {
  const [file] = await chooseFiles({ accept: '.json,application/json', single: true });
  return (await file?.text()) ?? null;
}
