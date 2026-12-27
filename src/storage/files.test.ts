import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { compile } from '@/core/compile/compile';
import { newProject } from '@/core/edit/items';
import { loadFixture } from '@/core/testing/fixtures';
import { projectToText, zipFiles } from './files';

describe('ZIP', () => {
  const { files } = compile(loadFixture('triage-bug'));

  it('contains exactly the compiled files, and only Markdown', () => {
    const entries = Object.entries(unzipSync(zipFiles(files)));
    expect(entries.map(([path, data]) => ({ path, content: strFromU8(data) }))).toEqual(files);
    expect(entries.every(([path]) => path.endsWith('.md'))).toBe(true);
    expect(entries.some(([path]) => path.endsWith('copilot-instructions.md'))).toBe(false);
  });

  it('gives the same bytes every time', () => {
    expect(zipFiles(files)).toEqual(zipFiles(files));
  });

  it('keeps Telugu text and names', () => {
    const file = { path: '.github/agents/సహాయకుడు.agent.md', content: 'నమస్తే 👋\n' };
    const entries = unzipSync(zipFiles([file]));
    expect(strFromU8(entries[file.path] ?? new Uint8Array())).toBe(file.content);
  });
});

it('writes a project the same way whatever order its fields were set in', () => {
  const project = newProject('p');
  const { name, ...rest } = project;
  expect(projectToText({ ...rest, name })).toBe(projectToText(project));
});
