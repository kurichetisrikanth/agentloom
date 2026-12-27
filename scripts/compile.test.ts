// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'agentloom-'));
});
afterEach(() => rmSync(folder, { recursive: true }));
const run = (...args: string[]) =>
  spawnSync(process.execPath, ['scripts/compile.ts', ...args], { encoding: 'utf8' });

it('writes a project to a folder, and refuses to overwrite it', () => {
  const out = join(folder, 'out');
  const project = 'fixtures/triage-bug/project.json';
  expect(run(project, out).status).toBe(0);
  const agent = '.github/agents/investigator.agent.md';
  const expected = readFileSync(`fixtures/triage-bug/expected/${agent}`, 'utf8');
  expect(readFileSync(join(out, agent), 'utf8')).toBe(expected);
  const again = run(project, out);
  expect(again.status).toBe(1);
  expect(again.stderr).toContain('is not empty');
});

it('explains a file that is not a project', () => {
  const result = run('package.json', join(folder, 'out'));
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('not a valid project');
  expect(readdirSync(folder)).toEqual([]);
});
