import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseProject } from '../model/parse.ts';
import type { FlowNode, Project } from '../model/project.ts';

export function loadFixture(name: string): Project {
  const result = parseProject(JSON.parse(readFileSync(`fixtures/${name}/project.json`, 'utf8')));
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.project;
}

/** Every expected file of a fixture, by path. */
export function loadExpected(name: string) {
  const root = `fixtures/${name}/expected`;
  const files: Record<string, string> = {};
  for (const path of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const full = join(root, path);
    if (statSync(full).isFile()) files[path] = readFileSync(full, 'utf8');
  }
  return files;
}

/** The same project with only the named steps, joined in a straight line. */
export function straighten(project: Project, stepIds: string[]): Project {
  const copy = structuredClone(project);
  const flow = copy.flows[0];
  if (!flow) throw new Error('No workflow');
  const ids = ['start', ...stepIds, 'end'];
  const nodes = ids.map((id) => flow.nodes.find((node) => node.id === id)) as FlowNode[];
  flow.nodes = nodes;
  flow.edges = ids
    .slice(1)
    .map((to, i) => ({ id: `s${i}`, from: ids[i] ?? '', to, kind: 'next' as const }));
  return copy;
}

/** Changes a copy, so tests cannot affect each other. */
export function changed(project: Project, change: (draft: Project) => void): Project {
  const copy = structuredClone(project);
  change(copy);
  return copy;
}

export function first<T>(list: T[]): T {
  const [item] = list;
  if (item === undefined) throw new Error('Empty list');
  return item;
}
