// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compile } from '../compile/compile.ts';
import { applyFix } from '../edit/fixes.ts';
import { parseProject } from '../model/parse.ts';
import type { Project } from '../model/project.ts';
import { changed, first, intoSubflow, loadFixture, straighten } from '../testing/fixtures.ts';
import { looksLikeSecret } from './secrets.ts';

const guided = straighten(loadFixture('feature-delivery'), ['plan', 'implement', 'review']);
const command = straighten(loadFixture('triage-bug'), ['investigate', 'fix-plan']);

const triage = loadFixture('triage-bug');
const feature = loadFixture('feature-delivery');
const agent = (project: Project, id: string) => {
  const found = project.agents.find((item) => item.id === id);
  if (!found) throw new Error(`No agent ${id}`);
  return found;
};
const setStep = (project: Project, id: string, values: object) =>
  Object.assign(first(project.flows).nodes.find((node) => node.id === id) ?? {}, values);
const edge = (project: Project, id: string) => {
  const found = first(project.flows).edges.find((item) => item.id === id);
  if (!found) throw new Error(`No line ${id}`);
  return found;
};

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
  V06: [
    ['a step nothing leads to', command, (p) => (edge(p, 's0').to = 'end')],
    ['a step that leads nowhere', command, (p) => first(p.flows).edges.pop()],
    ['a branch that leads nowhere', triage, (p) => delete edge(p, 'e4').to],
    ['a gate without a way to reject', feature, (p) => first(p.flows).edges.splice(3, 1)],
    ['a rejection without a limit', feature, (p) => delete edge(p, 'e4').maxAttempts],
    ['a loop without a limit', triage, (p) => (edge(p, 'e4').to = 'investigate')],
    [
      'a loop without a limit through a later step',
      triage,
      (p) => (edge(p, 'e9').to = 'investigate'),
    ],
    [
      'no way to End',
      command,
      (p) => {
        const flow = first(p.flows);
        flow.nodes = flow.nodes.filter((node) => node.id !== 'end');
        flow.edges.pop();
      },
    ],
  ],
  V08: [
    [
      'empty pattern',
      guided,
      (p) => (first(p.instructions).scope = { type: 'files', applyTo: ' ' }),
    ],
  ],
  V07: [
    [
      'one agent plans and implements',
      feature,
      (p) => setStep(p, 'implement', { agentId: 'planner' }),
    ],
    [
      'a prompt directly after the gate',
      feature,
      (p) => {
        first(p.flows).nodes.push({ id: 'x', type: 'prompt', title: 'X', text: 'x' });
        edge(p, 'e3').to = 'x';
        first(p.flows).edges.push({ id: 'x', from: 'x', to: 'implement', kind: 'next' });
      },
    ],
  ],
  V09: [
    ...(['edit', 'execute', 'agent'] as const).map(
      (tool): Case => [tool, feature, (p) => agent(p, 'planner').tools.push(tool)],
    ),
    [
      'an MCP tool',
      feature,
      (p) => {
        p.mcpServers.push({ id: 'm', name: 'm', connection: { type: 'existing' } });
        agent(p, 'planner').mcp.push({ serverId: 'm', tools: ['read_only'] });
      },
    ],
    [
      'an agent between two Strict gates',
      feature,
      (p) => {
        const flow = first(p.flows);
        flow.nodes.push({ id: 'g', type: 'gate', title: 'G', checklist: [], strength: 'strict' });
        edge(p, 'e5').to = 'g';
        flow.edges.push(
          { id: 'g1', from: 'g', to: 'review', kind: 'approved' },
          { id: 'g2', from: 'g', to: 'end', kind: 'rejected' },
        );
      },
    ],
    [
      'an agent that reaches the gate only through a limited branch',
      feature,
      (p) => {
        const flow = first(p.flows);
        agent(p, 'reviewer').tools.push('edit');
        flow.nodes.push({ id: 'd', type: 'decision', question: 'D' });
        edge(p, 'e1').to = 'review';
        edge(p, 'e5').to = 'end';
        edge(p, 'e6').to = 'd';
        flow.edges.push(
          { id: 'd1', from: 'd', to: 'plan', kind: 'branch', label: 'A', maxAttempts: 2 },
          { id: 'd2', from: 'd', to: 'end', kind: 'branch', label: 'B' },
        );
      },
    ],
  ],
  V16: [
    ['in One command mode', feature, (p) => (first(p.flows).mode = 'command')],
    ['in Coordinated mode', feature, (p) => (first(p.flows).mode = 'coordinated')],
  ],
  V17: [
    [
      'a sub-flow inside a sub-flow',
      intoSubflow(command, ['investigate']),
      (p) => {
        const part = p.flows[1] ?? first(p.flows);
        p.flows.push({ ...structuredClone(command.flows[0] ?? part), id: 'deep', slug: 'deep' });
        p.flows[2]?.nodes.splice(1, 2);
        part.nodes.push({ id: 'inner', type: 'subflow', flowId: 'deep' });
        for (const line of part.edges) if (line.to === 'part-end') line.to = 'inner';
        part.edges.push({ id: 'inner-next', from: 'inner', to: 'part-end', kind: 'next' });
      },
    ],
    [
      'a sub-flow without steps',
      intoSubflow(command, ['investigate']),
      (p) => {
        const part = p.flows[1] ?? first(p.flows);
        part.nodes = part.nodes.filter((node) => node.id !== 'investigate');
        part.edges = [{ id: 'only', from: 'part-start', to: 'part-end', kind: 'next' }];
      },
    ],
    [
      'a missing sub-flow',
      intoSubflow(command, ['investigate']),
      (p) => (p.flows = p.flows.slice(0, 1)),
    ],
    [
      'the workflow inside itself',
      intoSubflow(command, ['investigate']),
      (p) => setStep(p, 'use', { flowId: first(p.flows).id }),
    ],
  ],
  V18: [['starts with a prompt', guided, (p) => startWithPrompt(p)]],
  V23: [
    ['one branch', triage, (p) => dropEdge(p, 'e4')],
    [
      'five choices',
      triage,
      (p) => {
        for (const label of ['A', 'B', 'C']) {
          first(p.flows).edges.push({ id: label, from: 'next', to: 'end', kind: 'branch', label });
        }
      },
    ],
    ['a branch without a name', triage, (p) => delete edge(p, 'e3').label],
    ['two branches with one name', triage, (p) => (edge(p, 'e6').label = 'fix plan')],
    ['two times otherwise', triage, (p) => (edge(p, 'e3').otherwise = true)],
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

function startWithPrompt(p: Project) {
  const flow = first(p.flows);
  flow.nodes.push({ id: 'x', type: 'prompt', title: 'X', text: 'x' });
  const start = flow.edges.find((item) => item.from === 'start');
  if (start) start.to = 'x';
  flow.edges.push({ id: 'x', from: 'x', to: 'plan', kind: 'next' });
}
function dropEdge(p: Project, id: string) {
  const flow = first(p.flows);
  flow.edges = flow.edges.filter((item) => item.id !== id);
  flow.nodes = flow.nodes.filter((node) => node.id !== 'questions');
  flow.edges = flow.edges.filter((item) => item.from !== 'questions');
}

const passing: Record<string, Case[]> = {
  V01: [['both present', guided, () => {}]],
  V02: [['different names', guided, (p) => (first(p.agents).slug = 'planner-2')]],
  V03: [['64 characters', guided, (p) => (first(p.skills).slug = 'a'.repeat(64))]],
  V04: [['1024 characters', guided, (p) => (first(p.skills).description = 'a'.repeat(1024))]],
  V05: [
    ['a reference', guided, (p) => (first(p.instructions).body = 'Set API_TOKEN=${API_TOKEN}')],
  ],
  V06: [
    ['every step connected', triage, () => {}],
    [
      'a loop with a limit',
      triage,
      (p) => {
        Object.assign(edge(p, 'e4'), { to: 'investigate', maxAttempts: 2 });
        const flow = first(p.flows);
        flow.nodes = flow.nodes.filter((node) => node.id !== 'questions');
        flow.edges = flow.edges.filter((item) => item.from !== 'questions');
      },
    ],
    [
      'a loop limited on an earlier branch',
      triage,
      (p) => {
        edge(p, 'e4').maxAttempts = 2;
        edge(p, 'e9').to = 'investigate';
      },
    ],
  ],
  V07: [
    [
      'going back to an implementer after review',
      feature,
      (p) => {
        const flow = first(p.flows);
        flow.nodes.push({ id: 'd', type: 'decision', question: 'Ready?' });
        edge(p, 'e6').to = 'd';
        flow.edges.push(
          { id: 'd1', from: 'd', to: 'end', kind: 'branch', label: 'Yes' },
          { id: 'd2', from: 'd', to: 'plan', kind: 'branch', label: 'No', maxAttempts: 2 },
        );
      },
    ],
  ],
  V09: [
    ['read, search, web and todo', feature, (p) => agent(p, 'planner').tools.push('web', 'todo')],
    [
      'edit before an Ask gate',
      feature,
      (p) => {
        agent(p, 'planner').tools.push('edit');
        setStep(p, 'approve', { strength: 'ask' });
      },
    ],
  ],
  V16: [['in a Guided workflow', feature, () => {}]],
  V18: [['starts with a prompt in One command mode', command, () => {}]],
  V23: [
    ['otherwise without a name', triage, (p) => delete edge(p, 'e4').label],
    [
      'four choices',
      triage,
      (p) => {
        for (const label of ['A', 'B']) {
          first(p.flows).edges.push({ id: label, from: 'next', to: 'end', kind: 'branch', label });
        }
      },
    ],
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
  V20: [
    [
      '29,000 characters, with a higher limit in settings',
      guided,
      (p) => {
        first(p.agents).role = 'a'.repeat(29_000);
        p.target.agentSizeLimit = 30_000;
      },
    ],
  ],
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

it('shows only V07 when an agent is on both sides of a Strict gate', () => {
  const problems = ids(['', feature, (p) => setStep(p, 'implement', { agentId: 'planner' })]);
  expect(problems).not.toContain('V19');
});

it('needs a description for a coordinator', () => {
  const change = (p: Project) =>
    Object.assign(first(p.flows), { mode: 'coordinated', description: '' });
  expect(ids(['', guided, change])).toEqual(['V01']);
});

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
    const found = problems('Work on {{ticket}} in {{CWD}} or {{Cwd}}.');
    // {{CWD}} is a placeholder of our own, so it is listed as one.
    expect(found.map((problem) => problem.id)).toEqual(['V13']);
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

describe('sub-flows', () => {
  const part = intoSubflow(guided, ['plan']);

  it('are checked like the main workflow', () => {
    const problems = compile(
      changed(part, (p) => {
        p.flows[1]?.nodes.push({ id: 'lost', type: 'prompt', title: 'Lost', text: '' });
      }),
    ).problems;
    expect(problems.map(({ id, itemId }) => [id, itemId])).toEqual([
      ['V22', 'lost'],
      ['V06', 'lost'],
    ]);
  });

  it('may be unfinished while they are not used', () => {
    const { problems } = compile(
      changed(guided, (p) => {
        const flow = structuredClone(part.flows[1] ?? first(p.flows));
        flow.nodes = flow.nodes.filter((node) => node.id !== 'plan');
        p.flows.push({ ...flow, edges: [] });
      }),
    );
    expect(problems.map(({ id, level }) => [id, level])).toEqual([['V15', 'info']]);
  });

  it('cannot contain a Strict gate, and say so once', () => {
    for (const mode of ['guided', 'command'] as const) {
      const { problems } = compile(
        changed(intoSubflow(feature, ['plan']), (p) => {
          first(p.flows).mode = mode;
          first(p.flows).description = 'Delivers a feature.';
          const inner = p.flows[1] ?? first(p.flows);
          for (const line of inner.edges) if (line.to === 'part-end') line.to = 'inner-gate';
          inner.nodes.push({
            id: 'inner-gate',
            type: 'gate',
            title: 'Check',
            checklist: [],
            strength: 'strict',
          });
          inner.edges.push(
            { id: 'yes', from: 'inner-gate', to: 'part-end', kind: 'approved' },
            { id: 'no', from: 'inner-gate', to: 'part-end', kind: 'rejected' },
          );
        }),
      );
      const found = problems.filter(({ id, itemId }) => id === 'V16' && itemId === 'inner-gate');
      expect(found).toHaveLength(1);
      expect(found[0]?.message).toContain('in the sub-flow "Part"');
    }
  });

  it('can be used only once in a Guided workflow if they have an agent', () => {
    const { problems } = compile(
      changed(part, (p) => {
        const flow = first(p.flows);
        flow.nodes.push({ id: 'again', type: 'subflow', flowId: 'part' });
        for (const line of flow.edges) if (line.to === 'end') line.to = 'again';
        flow.edges.push({ id: 'again-next', from: 'again', to: 'end', kind: 'next' });
      }),
    );
    expect(problems.map(({ id, itemId }) => [id, itemId])).toEqual([['V19', 'part']]);
  });
});

describe('warnings and hints', () => {
  const found = (base: Project, change: (draft: Project) => void) =>
    compile(changed(base, change)).problems.map(({ id, level, itemId }) => [id, level, itemId]);
  const every = ['read', 'search', 'edit', 'execute', 'agent', 'web', 'todo'] as const;

  it('V10: an agent with every tool', () => {
    expect(found(guided, (p) => (first(p.agents).tools = [...every]))).toEqual([
      ['V10', 'warning', 'planner'],
    ]);
    expect(found(guided, (p) => (first(p.agents).tools = every.slice(1)))).toEqual([]);
  });

  it('V11: a model that is not in the list', () => {
    const use = (models: string[]) => (p: Project) => {
      first(p.agents).model = 'Model A';
      p.target.allowedModels = models;
    };
    expect(found(guided, use(['Model B']))).toEqual([['V11', 'warning', 'planner']]);
    expect(found(guided, use(['Model A']))).toEqual([]);
  });

  it('V12: a large agent file, and which part takes the most space', () => {
    const { problems, files } = compile(
      changed(guided, (p) => (first(p.instructions).body = 'a'.repeat(12_000))),
    );
    expect(problems.map(({ id }) => id)).toEqual(['V12', 'V12']);
    expect(problems[0]?.message).toContain(
      'The largest attached or added part is "Coding standards"',
    );
    expect(files.length).toBeGreaterThan(0);
    expect(
      found(guided, (p) => {
        first(p.instructions).body = 'a'.repeat(12_000);
        p.target.agentSizeLimit = 20_000;
      }),
    ).toEqual([]);
  });

  it('V13: placeholders, with the item that has them', () => {
    const { problems } = compile(
      changed(guided, (p) => (first(p.instructions).body = 'Ask {{TEAM}} about {{topic}}.')),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      id: 'V13',
      level: 'warning',
      itemId: first(guided.instructions).id,
    });
    expect(problems[0]?.message).toContain(
      'Fill in {{TEAM}} at work, in .github/agents/implementer.agent.md and .github/agents/reviewer.agent.md',
    );
  });

  it('V14: experimental buttons', () => {
    expect(found(guided, (p) => (p.target.handoff = 'tool')).map(([id]) => id)).toEqual(['V14']);
    expect(found(command, (p) => (p.target.handoff = 'tool'))).toEqual([]);
  });

  it('V15: items that nothing uses, but not prompts', () => {
    const skill = { slug: 'x', title: 'X', description: 'd', body: 'b' };
    expect(
      found(guided, (p) => {
        p.agents.push({ ...first(p.agents), id: 'spare', slug: 'spare', name: 'Spare' });
        p.instructions.push({
          id: 'i',
          slug: 'i',
          title: 'I',
          body: 'b',
          scope: { type: 'attached' },
        });
        p.skills.push({ ...skill, id: 's', kind: 'skill' });
        p.skills.push({ ...skill, id: 'c', slug: 'c', kind: 'prompt' });
        p.mcpServers.push({ id: 'm', name: 'm', connection: { type: 'existing' } });
      }),
    ).toEqual(['spare', 'i', 's', 'm'].map((id) => ['V15', 'info', id]));
  });

  it('V24: a step that needs a tool its agent does not have', () => {
    const base = changed(guided, (p) => {
      p.mcpServers.push({ id: 'm', name: 'tracker', connection: { type: 'existing' } });
      first(p.flows).nodes.push({ id: 'x', type: 'mcp', serverId: 'm', tool: 'get', task: '' });
      edge(p, 's3').to = 'x';
      first(p.flows).edges.push({ id: 'x', from: 'x', to: 'end', kind: 'next' });
    });
    expect(found(base, () => {})).toEqual([['V24', 'warning', 'reviewer']]);
    expect(
      found(base, (p) => agent(p, 'reviewer').mcp.push({ serverId: 'm', tools: ['get'] })),
    ).toEqual([]);
  });

  it('V02: two new MCP servers with one name', () => {
    const add = (includeMcpJson: boolean) => (p: Project) => {
      p.target.includeMcpJson = includeMcpJson;
      for (const id of ['a', 'b']) {
        p.mcpServers.push({ id, name: 'same', connection: { type: 'http', url: 'https://x.y' } });
      }
    };
    expect(found(guided, add(true))).toEqual([['V02', 'error', 'b']]);
    expect(found(guided, add(false)).map(([id]) => id)).toEqual(['V15', 'V15']);
  });
});

it('says how to fix every problem that blocks export', () => {
  const advice =
    /needs|Use |use |Connect|Turn|Duplicate|duplicate|Delete|Open|Put|Set|Switch|Shorten|Rename|Give|must|can have only one|cannot contain|with the same name|without a name/;
  for (const cases of Object.values(failing)) {
    for (const [, base, change] of cases) {
      for (const { level, message } of compile(changed(base, change)).problems) {
        if (level === 'error') expect(message).toMatch(advice);
      }
    }
  }
});

describe('fixes', () => {
  let count = 0;
  const newId = () => `new-${++count}`;
  /** Every problem that offers a fix is gone after the fix, and the project is still valid. */
  const solved = Object.entries(failing).flatMap(([rule, cases]) =>
    cases.flatMap(([name, base, change]) => {
      const project = changed(base, change);
      return compile(project)
        .problems.filter(({ id, fixes }) => id === rule && fixes)
        .flatMap(({ fixes = [], itemId = '', message }) =>
          fixes.map((fix) => ({ rule, name, fix, project, itemId, message })),
        );
    }),
  );

  it('covers every rule that can be fixed safely', () => {
    expect([...new Set(solved.map(({ rule }) => rule))].sort()).toEqual(
      ['V02', 'V03', 'V06', 'V07', 'V09', 'V16', 'V17', 'V19'].sort(),
    );
  });

  it.each(solved)('$rule, $name: $fix', ({ fix, project, itemId, message }) => {
    const before = structuredClone(project);
    const after = applyFix(project, fix, itemId, newId);
    expect(project).toEqual(before);
    expect(compile(after).problems.map((problem) => problem.message)).not.toContain(message);
    if (parseProject(project).ok) expect(parseProject(after)).toMatchObject({ ok: true });
  });

  it('gives each step its own agent, and keeps what is attached', () => {
    const project = changed(guided, (p) => setStep(p, 'review', { agentId: 'implementer' }));
    const after = applyFix(project, 'split-agent', 'implementer', newId);
    const copy = after.agents.at(-1);
    expect(copy).toMatchObject({ name: 'Implementer 2', slug: 'implementer-2' });
    expect(copy?.instructionIds).toEqual(agent(project, 'implementer').instructionIds);
    expect(compile(after).files.length).toBeGreaterThan(0);
  });

  it('solves warnings too', () => {
    const project = changed(guided, (p) => {
      p.target.handoff = 'tool';
      first(p.agents).model = 'Unknown';
      p.skills.push({ id: 's', slug: 's', title: 'S', kind: 'skill', description: 'd', body: 'b' });
    });
    let after = project;
    for (const { fixes, itemId = '' } of compile(project).problems) {
      for (const fix of fixes ?? []) after = applyFix(after, fix, itemId, newId);
    }
    expect(compile(after).problems).toEqual([]);
  });
});
