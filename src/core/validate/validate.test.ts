// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compile } from '../compile/compile.ts';
import type { Project } from '../model/project.ts';
import { changed, first, loadFixture, straighten } from '../testing/fixtures.ts';
import { looksLikeSecret } from './secrets.ts';

const guided = straighten(loadFixture('feature-delivery'), ['plan', 'implement', 'review']);
const command = straighten(loadFixture('triage-bug'), ['investigate', 'fix-plan']);

type Case = [name: string, base: Project, change: (draft: Project) => void];
const ids = ([, base, change]: Case) =>
  compile(changed(base, change)).problems.map((problem) => problem.id);

it('finds no problems in the straight-line fixtures', () => {
  expect(compile(guided).problems).toEqual([]);
  expect(compile(command).problems).toEqual([]);
});

const failing: Record<string, Case[]> = {
  V01: [
    ['no description', guided, (p) => (first(p.agents).description = ' ')],
    ['no role', guided, (p) => (first(p.agents).role = '')],
  ],
  V02: [
    ['same agent file, different case', guided, (p) => (first(p.agents).slug = 'Reviewer')],
    [
      'a skill with the name of the workflow',
      command,
      (p) =>
        p.skills.push({
          id: 's',
          slug: 'triage-bug',
          title: 'S',
          kind: 'skill',
          description: 'd',
          body: 'b',
        }),
    ],
  ],
  V03: [
    ['capitals and spaces', guided, (p) => (first(p.skills).slug = 'Feature Request')],
    ['65 characters', guided, (p) => (first(p.skills).slug = 'a'.repeat(65))],
    ['the workflow command', command, (p) => (first(p.flows).slug = 'triage_bug')],
  ],
  V04: [
    ['1025 characters', guided, (p) => (first(p.skills).description = 'a'.repeat(1025))],
    ['missing', guided, (p) => (first(p.skills).description = '')],
    ['missing on the workflow', command, (p) => (first(p.flows).description = '')],
  ],
  V05: [
    ['in an instruction', guided, (p) => (first(p.instructions).body = `ghp_${'a1'.repeat(18)}`)],
    [
      'in an MCP setting',
      guided,
      (p) =>
        p.mcpServers.push({
          id: 'm',
          name: 'm',
          connection: {
            type: 'command',
            command: 'x',
            args: [],
            env: { API_TOKEN: 'abc123def456' },
          },
        }),
    ],
  ],
  V08: [
    [
      'empty pattern',
      guided,
      (p) => (first(p.instructions).scope = { type: 'files', applyTo: ' ' }),
    ],
  ],
  V19: [
    [
      'one agent in two steps',
      guided,
      (p) => {
        const step = first(p.flows).nodes.find((node) => node.id === 'review');
        if (step?.type === 'agent') step.agentId = 'planner';
      },
    ],
  ],
  V20: [['30,001 characters', guided, (p) => (first(p.agents).role = 'a'.repeat(30_001))]],
};

const passing: Record<string, Case[]> = {
  V01: [['both present', guided, () => {}]],
  V02: [['different names', guided, (p) => (first(p.agents).slug = 'planner-2')]],
  V03: [['64 characters', guided, (p) => (first(p.skills).slug = 'a'.repeat(64))]],
  V04: [['1024 characters', guided, (p) => (first(p.skills).description = 'a'.repeat(1024))]],
  V05: [
    ['a reference', guided, (p) => (first(p.instructions).body = 'Set API_TOKEN=${API_TOKEN}')],
  ],
  V08: [
    [
      'a pattern',
      guided,
      (p) => (first(p.instructions).scope = { type: 'files', applyTo: 'src/**' }),
    ],
  ],
  V19: [
    [
      'one agent in two steps of a One command workflow',
      command,
      (p) => {
        const flow = first(p.flows);
        flow.nodes = flow.nodes.map((node) =>
          node.id === 'fix-plan'
            ? { id: 'fix-plan', type: 'agent', agentId: 'investigator', task: 'Again' }
            : node,
        );
      },
    ],
  ],
  V20: [['29,000 characters', guided, (p) => (first(p.agents).role = 'a'.repeat(29_000))]],
};

for (const [id, cases] of Object.entries(failing)) {
  describe(id, () => {
    it.each(cases)('fails: %s', (...entry) => {
      expect(ids(entry)).toContain(id);
      expect(compile(changed(entry[1], entry[2])).files).toEqual([]);
    });
    it.each(passing[id] ?? [])('passes: %s', (...entry) => {
      expect(ids(entry)).toEqual([]);
    });
  });
}

describe('V21', () => {
  const problems = (role: string) =>
    compile(changed(guided, (p) => (first(p.agents).role = role))).problems;

  it('warns when agent text uses a name Copilot fills in itself', () => {
    expect(problems('Work in {{cwd}} and {{ homedir }}.')).toEqual([
      {
        id: 'V21',
        level: 'warning',
        message:
          'Agent "Planner" uses {{cwd}} and {{homedir}}, which Copilot fills in itself. Rename them if you meant your own variables.',
        itemId: 'planner',
      },
    ]);
  });
  it('looks at attached text too', () => {
    const { problems: found, files } = compile(
      changed(guided, (p) => (first(p.instructions).body = 'Use {{shellToolName}}')),
    );
    expect(found.map((problem) => problem.id)).toEqual(['V21', 'V21']);
    expect(files.length).toBeGreaterThan(0);
  });
  it('allows other names, and compares capitals', () => {
    expect(problems('Work on {{ticket}} in {{CWD}} or {{Cwd}}.')).toEqual([]);
  });
});

describe('secrets', () => {
  it.each([
    'AKIAIOSFODNN7EXAMPLE',
    'password = "hunter2hunter2"',
    'postgres://admin:s3cretpw@db/app',
    '-----BEGIN RSA PRIVATE KEY-----',
  ])('finds %s', (text) => expect(looksLikeSecret(text)).toBe(true));
  it.each([
    'Never log a password or token.',
    'token: ${GITHUB_TOKEN}',
    'api_key={{API_KEY_V2}}',
    'Use the secret: ask the owner for access.',
    'postgres://user:${DB_PASSWORD}@db/app',
    'See https://example.com/docs:guide',
  ])('allows %s', (text) => expect(looksLikeSecret(text)).toBe(false));

  it('never repeats the secret in the message', () => {
    const secret = `ghp_${'a1'.repeat(18)}`;
    const { problems } = compile(changed(guided, (p) => (first(p.agents).role = secret)));
    expect(JSON.stringify(problems)).not.toContain(secret);
  });
});
