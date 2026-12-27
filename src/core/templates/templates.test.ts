// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compile } from '../compile/compile.ts';
import { parseProject } from '../model/parse.ts';
import { importFiles } from '../targets/copilot-harness/import.ts';
import { templates } from './templates.ts';

describe.each(templates.map((item) => [item.name, item] as const))('%s', (_, { project }) => {
  it('exports without anything to fix or to know', () => {
    expect(parseProject(project)).toEqual({ ok: true, project });
    const { files, problems } = compile(project);
    expect(problems).toEqual([]);
    expect(files.length).toBeGreaterThan(2);
  });

  it('comes back from its own Markdown', () => {
    const files = compile(project).files;
    const { found } = importFiles(files, { newId: () => crypto.randomUUID() });
    expect(found.filter(({ status }) => status === 'failed')).toEqual([]);
  });
});

it('has different names for every template', () => {
  const slugs = templates.flatMap(({ project }) => project.agents.map(({ slug }) => slug));
  expect(new Set(slugs).size).toBe(slugs.length);
});
