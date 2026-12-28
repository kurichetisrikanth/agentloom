import { describe, expect, test } from 'vitest';
import { compile } from '../compile/compile.ts';
import { widthOf } from '../edit/flow.ts';
import { newProject } from '../edit/items.ts';
import { endlessLines, exitsOf } from '../model/graph.ts';
import { parseProject } from '../model/parse.ts';
import type { Project } from '../model/project.ts';
import { templates } from '../templates/templates.ts';
import { changed, first, loadFixture } from '../testing/fixtures.ts';
import { LEFT_OUT, SHORTENED } from './changes.ts';
import { buildMessage, correctionMessage, MAX_MESSAGE } from './message.ts';
import { readAnswer } from './read.ts';
import { blockedBy, outcomeOf, type Review, reviewChanges, safeKeys, toggle } from './review.ts';
import { looksInternal, withoutSensitive } from './sensitive.ts';

const feature = () => loadFixture('feature-delivery');
const newId = (key: string) => {
  let n = 0;
  return () => `n${key}-${n++}`;
};
const answer = (changes: unknown[], notes: string[] = []) => JSON.stringify({ notes, changes });

function review(project: Project, ...changes: unknown[]): Review {
  const result = readAnswer(answer(changes));
  if (!result.ok) throw new Error(result.problem);
  expect(result.answer.problems).toEqual([]);
  return reviewChanges(project, result.answer.changes, newId);
}
const every = (r: Review) => new Set(r.proposals.map(({ key }) => key));
const accept = (r: Review, keys = every(r)) => outcomeOf(r, keys).project;
const flowOf = (project: Project) => first(project.flows);
/** "start > plan > approve", following the first way out of each step, with names for new steps. */
function path(project: Project) {
  const flow = flowOf(project);
  const names: string[] = [];
  for (let id: string | undefined = 'start'; id && names.length < 30; ) {
    const node = flow.nodes.find((item) => item.id === id);
    const agent = node?.type === 'agent' && project.agents.find((a) => a.id === node.agentId);
    names.push(agent ? agent.name : node?.type === 'gate' ? node.title : (node?.type ?? '?'));
    id = exitsOf(flow, id)[0]?.to;
  }
  return names.join(' > ');
}

/** No two cards of the main workflow cover each other. */
function expectApart(project: Project) {
  const places = flowOf(project).nodes.map((node) => ({
    id: node.id,
    width: widthOf(node.type),
    ...(project.view.positions[node.id] ?? { x: 0, y: 0 }),
  }));
  for (const a of places) {
    for (const b of places) {
      if (a.id === b.id || a.x > b.x) continue;
      const apart = a.x + a.width <= b.x || Math.abs(a.y - b.y) >= 100;
      expect(apart, `${a.id} and ${b.id}`).toBe(true);
    }
  }
}

const agent = (id: string, rest: object = {}) => ({
  do: 'add',
  type: 'agent',
  id,
  name: 'Security reviewer',
  description: 'Checks for security problems.',
  role: 'You look for security problems.',
  ...rest,
});
const step = (id: string, uses: string, rest: object = {}) => ({
  do: 'add',
  type: 'step',
  kind: 'agent',
  id,
  agent: uses,
  task: 'Do it.',
  ...rest,
});

describe('reading an answer', () => {
  const good = answer([{ do: 'remove', type: 'step', id: 'plan' }], ['Fine.']);
  const count = (text: string) => {
    const result = readAnswer(text);
    return result.ok ? result.answer.changes.length : result.problem;
  };

  test.each([
    ['only JSON', good],
    ['text around it', `Sure! Here {it} is:\n\n${good}\n\nTell me [if] that works.`],
    ['a code block', `\`\`\`json\n${good}\n\`\`\``],
    ['a list without an object', JSON.stringify([{ do: 'remove', type: 'step', id: 'plan' }])],
    ['one change', '{"do":"remove","type":"step","id":"plan"}'],
    ['a comma too many', '{"changes":[{"do":"remove","type":"step","id":"plan",},],}'],
    ['a message and an earlier answer', `${answer([])}\nNo, this:\n${good}`],
  ])('finds the change in %s', (_, text) => {
    expect(count(text)).toBe(1);
  });

  test('accepts line breaks and code fences inside a text', () => {
    const text = `{"changes":[{"do":"update","type":"agent","id":"planner","set":{"role":"One\n\`\`\`js\nif (a) { b[0] }\n\`\`\`\n"}}]}`;
    const result = readAnswer(`\`\`\`json\n${text}\n\`\`\``);
    expect(result).toMatchObject({
      answer: { changes: [{ change: { set: { role: 'One\n```js\nif (a) { b[0] }\n```\n' } } }] },
    });
  });

  test('collects changes that come in separate blocks', () => {
    const one = '{"do":"remove","type":"step","id":"plan"}';
    expect(count(`First:\n${one}\nThen:\n${one}`)).toBe(2);
  });

  test('never takes a part of an answer that was cut off for the whole', () => {
    const long = answer([
      { do: 'remove', type: 'step', id: 'plan' },
      { do: 'remove', type: 'step', id: 'review' },
    ]);
    // Only the last bracket may be missing, because then every change is there.
    for (let end = long.indexOf('"changes"') + 12; end < long.length - 1; end++) {
      expect(count(long.slice(0, end))).toMatch(/incomplete/);
    }
  });

  test('knows its own message, and finds the answer behind it', () => {
    const message = buildMessage(feature(), { kind: 'own', text: 'x' }, { hide: true }).text;
    expect(count(message)).toMatch(/message from the app/);
    expect(count(`${message}\n\nCopilot:\n${good}`)).toBe(1);
  });

  test.each(['', 'Sorry, I cannot do that.', '{"a": 1}', '[]', '{{{{[[[', 'x'.repeat(500_000)])(
    'refuses other text',
    (text) => {
      expect(readAnswer(text).ok).toBe(false);
    },
  );

  test('keeps the good changes when one is wrong, and says what is wrong', () => {
    const result = readAnswer(
      answer([
        { do: 'remove', type: 'step', id: 'plan' },
        { do: 'explode' },
        { do: 'add', type: 'gate', id: 'x' },
        { do: 'add', type: 'agent', id: 'x', name: 'X', tools: ['laser'] },
        null,
      ]),
    );
    if (!result.ok) throw new Error();
    expect(result.answer.changes.map(({ number }) => number)).toEqual([1]);
    expect(result.answer.problems).toHaveLength(4);
    expect(result.answer.problems[0]).toMatch(/Change 2: "do" is "explode"/);
    expect(result.answer.problems[2]).toMatch(/tools/);
  });

  test('names fields it cannot use, and ignores null', () => {
    const result = readAnswer(answer([agent('a', { model: 'best', boundaries: null })]));
    expect(result).toMatchObject({ answer: { problems: [], ignored: ['Change 1: model'] } });
  });
});

describe('applying changes', () => {
  test('puts a new step on the line behind another one', () => {
    const r = review(feature(), agent('a'), step('s', 'a', { after: 'implement' }));
    const result = accept(r);
    expect(path(result)).toBe(
      'start > Planner > Approve plan > Implementer > Security reviewer > Reviewer > end',
    );
    expect(compile(result).problems.filter(({ level }) => level === 'error')).toEqual([]);
  });

  test('does not depend on the order of the answer', () => {
    const list = [agent('a'), step('s', 'a', { after: 't' }), agent('b', { name: 'Tester' })];
    const last = step('t', 'b', { after: 'review' });
    const forwards = accept(review(feature(), ...list, last));
    expect(path(forwards)).toMatch(/Reviewer > Tester > Security reviewer > end$/);
    expect(path(accept(review(feature(), last, ...list.toReversed())))).toBe(path(forwards));
  });

  test('creates a whole workflow with a loop, and gives the loop a limit', () => {
    const result = accept(
      review(
        newProject('p'),
        { do: 'update', type: 'workflow', set: { name: 'Fix bugs', description: 'Fixes a bug.' } },
        agent('a', { name: 'Finder' }),
        agent('b', { name: 'Fixer' }),
        step('s1', 'a', { after: 'start' }),
        step('s2', 'b', { after: 's1' }),
        {
          do: 'add',
          type: 'step',
          kind: 'decision',
          id: 'd',
          question: 'Is it fixed?',
          after: 's2',
          branches: [
            { name: 'No', otherwise: true, to: 's2' },
            { name: 'Yes', condition: 'All tests pass' },
          ],
        },
      ),
    );
    const flow = flowOf(result);
    expect(flow.name).toBe('Fix bugs');
    expect(path(result)).toBe('start > Finder > Fixer > decision > end');
    expect(flow.edges.find((edge) => edge.otherwise)?.maxAttempts).toBe(3);
    expect(endlessLines(flow.edges)).toEqual([]);
    expect(compile(result).problems.filter(({ level }) => level === 'error')).toEqual([]);
  });

  test('new steps never lie on another step', () => {
    const branches = ['A', 'B', 'C'].map((name) => ({ name, to: `s${name}` }));
    const result = accept(
      review(
        feature(),
        agent('a'),
        {
          do: 'add',
          type: 'step',
          kind: 'ask',
          id: 'q',
          question: 'Which?',
          after: 'plan',
          branches,
        },
        ...['A', 'B', 'C'].map((name) => step(`s${name}`, 'a', { next: 'approve' })),
      ),
    );
    expectApart(result);
  });

  test('new branches stay clear of the steps that were there', () => {
    const base = loadFixture('triage-bug');
    const before = first(exitsOf(flowOf(base), 'start')).to;
    const result = accept(
      review(
        base,
        agent('a'),
        {
          do: 'add',
          type: 'step',
          kind: 'decision',
          id: 'd',
          question: 'How large?',
          after: before,
          branches: [
            { name: 'Small', condition: 'One file', to: 's1' },
            { name: 'Large', condition: 'More', to: 's2' },
            { name: 'Otherwise', otherwise: true },
          ],
        },
        step('s1', 'a', { next: 'end' }),
        step('s2', 'a', { next: 'end' }),
      ),
    );
    expectApart(result);
  });

  test('finds an item by its name when only one has it', () => {
    const r = review(feature(), step('s', 'reviewer', { after: 'Planner' }));
    expect(r.refused).toEqual([]);
    expect(path(accept(r))).toMatch(/^start > Planner > Reviewer > /);
  });

  test('refuses what cannot be done, and does the rest', () => {
    const r = review(
      feature(),
      step('s', 'nobody', { after: 'plan' }),
      { do: 'remove', type: 'step', id: 'start' },
      { do: 'connect', from: 'plan', to: 'plan' },
      { do: 'connect', from: 'approve', to: 'end' },
      { do: 'update', type: 'step', id: 'approve', set: { task: 'x' } },
      { do: 'remove', type: 'step', id: 'review' },
    );
    expect(r.refused).toEqual([
      'Change 1: There is no agent "nobody".',
      'Change 2: Start and End always stay.',
      'Change 3: A step cannot lead to itself.',
      'Change 4: "branch" must say which way out of "approve" to use.',
      'Change 5: A step of kind "gate" has no task.',
    ]);
    expect(r.proposals.map(({ title }) => title)).toEqual(['Remove step Reviewer']);
  });

  test('a step and its agent can both be removed', () => {
    const r = review(
      feature(),
      { do: 'remove', type: 'step', id: 'review' },
      { do: 'remove', type: 'agent', id: 'reviewer' },
    );
    expect(r.refused).toEqual([]);
    expect(accept(r).agents.map(({ id }) => id)).toEqual(['planner', 'implementer']);
  });

  test('leaves out what is already so', () => {
    const r = review(
      feature(),
      { do: 'connect', from: 'plan', to: 'approve' },
      { do: 'attach', type: 'tool', agent: 'implementer', id: 'edit' },
    );
    expect(r).toMatchObject({ proposals: [], refused: [], idle: 2 });
  });

  test('refuses a text that would lose what the app had shortened', () => {
    for (const role of [`Plan. ${SHORTENED}: 900 more characters]`, `Plan.\n${LEFT_OUT}`]) {
      const result = readAnswer(
        answer([{ do: 'update', type: 'agent', id: 'planner', set: { role } }]),
      );
      expect(result).toMatchObject({ answer: { changes: [], problems: [/shortened/] } });
    }
  });

  test('changes texts, scopes and branches', () => {
    const triage = first(templates.filter(({ project }) => project.instructions.length > 0));
    const instruction = first(triage.project.instructions);
    const result = accept(
      review(triage.project, {
        do: 'update',
        type: 'instruction',
        id: instruction.id,
        set: { name: 'New name', text: 'New text', scope: 'files', files: 'src/**' },
      }),
    );
    expect(first(result.instructions)).toMatchObject({
      title: 'New name',
      body: 'New text',
      scope: { type: 'files', applyTo: 'src/**' },
    });
  });

  test('any part of an answer gives a project that can be saved', () => {
    // The same mix of changes every time, chosen by a simple generator.
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const ids = ['start', 'end', 'plan', 'approve', 'implement', 'review', 'n1', 'n2', 'n3', 'no'];
    const id = () => ids[random(ids.length)] ?? '';
    const make = [
      () => step(id(), ['planner', 'a1'][random(2)] ?? '', { after: id(), next: id() }),
      () => agent('a1', { tools: ['edit'] }),
      () => ({ do: 'remove', type: 'step', id: id() }),
      () => ({ do: 'connect', from: id(), to: id(), branch: 'approved' }),
      () => ({ do: 'connect', from: id(), to: id() }),
      () => ({ do: 'remove', type: 'agent', id: 'planner' }),
      () => ({
        do: 'add',
        type: 'step',
        kind: 'gate',
        id: id(),
        name: 'G',
        after: id(),
        rejected: id(),
      }),
      () => ({
        do: 'add',
        type: 'step',
        kind: 'ask',
        id: id(),
        question: 'Q',
        after: id(),
        branches: [{ name: 'A', to: id() }, { name: 'B' }],
      }),
    ];
    const base = feature();
    const before = JSON.stringify(base);
    for (let round = 0; round < 60; round++) {
      const list = Array.from({ length: 6 }, () => make[random(make.length)]?.());
      const r = review(base, ...list);
      for (const keys of [every(r), safeKeys(r), new Set([...every(r)].filter(() => random(2)))]) {
        const { project } = outcomeOf(r, keys);
        expect(parseProject(JSON.parse(JSON.stringify(project))).ok).toBe(true);
      }
    }
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe('what the user has to decide', () => {
  const risky = (r: Review) =>
    r.proposals.filter(({ risks }) => risks.length > 0).map(({ title }) => title);

  test('a new agent never brings edit, execute or agent with it', () => {
    const r = review(
      feature(),
      agent('a', { tools: ['read', 'edit', 'execute', 'agent'] }),
      step('s', 'a', { after: 'implement' }),
    );
    expect(risky(r)).toEqual([
      'Give Security reviewer the tool edit',
      'Give Security reviewer the tool execute',
      'Give Security reviewer the tool agent',
    ]);
    const made = accept(r, safeKeys(r)).agents.at(-1);
    expect(made).toMatchObject({ name: 'Security reviewer', tools: ['read'] });
  });

  test.each([
    [
      'a tool in an update',
      { do: 'update', type: 'agent', id: 'planner', set: { tools: ['read', 'search', 'edit'] } },
    ],
    ['a removed gate', { do: 'remove', type: 'step', id: 'approve' }],
    ['a weaker gate', { do: 'update', type: 'step', id: 'approve', set: { strength: 'ask' } }],
    ['a line around a gate', { do: 'connect', from: 'plan', to: 'implement' }],
    [
      'a rejection that goes on',
      { do: 'connect', from: 'approve', branch: 'rejected', to: 'review' },
    ],
    ['a step for an agent that can edit', step('s', 'implementer', { after: 'plan' })],
    [
      'another agent that can edit',
      { do: 'update', type: 'step', id: 'plan', set: { agent: 'implementer' } },
    ],
  ])('%s is never part of "accept all"', (_, change) => {
    const base = feature();
    const r = review(base, change, {
      do: 'update',
      type: 'agent',
      id: 'reviewer',
      set: { role: 'x' },
    });
    expect(risky(r)).toHaveLength(1);
    const safe = outcomeOf(r, safeKeys(r));
    expect(safe.hidden).toEqual([]);
    expect(safe.project.agents.at(-1)?.role).toBe('x');
    // The tools and the workflow are as they were.
    expect(flowOf(safe.project)).toEqual(flowOf(base));
    expect(safe.project.agents.map(({ tools }) => tools)).toEqual(
      base.agents.map(({ tools }) => tools),
    );
  });

  test('every way to an MCP tool is shown', () => {
    const r = review(
      feature(),
      { do: 'add', type: 'server', id: 'm', name: 'jira' },
      { do: 'attach', type: 'server', agent: 'planner', id: 'm' },
      {
        do: 'add',
        type: 'step',
        kind: 'mcp',
        id: 's',
        server: 'm',
        tool: 'get',
        task: 'x',
        after: 'plan',
      },
    );
    expect(risky(r)).toEqual(['Give Planner the MCP server jira', 'Add MCP step get']);
  });

  test('moving a gate or adding one is not a risk by itself', () => {
    const r = review(feature(), {
      do: 'add',
      type: 'step',
      kind: 'gate',
      id: 'g',
      name: 'Approve the result',
      after: 'review',
    });
    expect(risky(r)).toEqual([]);
    expect(path(accept(r))).toMatch(/Reviewer > Approve the result > end$/);
  });

  test('changes that go around a gate only together are found', () => {
    const r = review(
      feature(),
      agent('a'),
      step('s', 'a', { after: 'start' }),
      {
        do: 'add',
        type: 'step',
        kind: 'ask',
        id: 'q',
        question: 'Is it small?',
        after: 'plan',
        branches: [{ name: 'No' }, { name: 'Yes' }],
      },
      step('t', 'a'),
      { do: 'connect', from: 'q', branch: 'Yes', to: 't' },
      { do: 'connect', from: 't', to: 'implement' },
    );
    const both = outcomeOf(r, every(r));
    const shown = r.proposals.flatMap(({ risks }) => risks);
    expect([...both.hidden, ...shown].map(({ text }) => text)).toContain(
      '2 steps could run without the approval "Approve plan".',
    );
    // "Accept all" takes both lines, so it must be stopped by the question about them.
    expect(outcomeOf(r, safeKeys(r)).hidden).toHaveLength(1);
  });

  test('choosing a change takes what it needs, but never a risk', () => {
    const r = review(feature(), agent('a'), step('s', 'a', { after: 'implement' }), {
      do: 'add',
      type: 'step',
      kind: 'mcp',
      id: 'm',
      server: 'none',
      tool: 't',
      task: 'x',
    });
    expect([...toggle(r, new Set(), '2')].sort()).toEqual(['1', '2']);
    expect([...toggle(r, new Set(['1', '2']), '1')]).toEqual([]);

    const risk = review(
      feature(),
      step('r', 'implementer', { after: 'plan' }),
      agent('a'),
      step('s', 'a', { after: 'r' }),
    );
    expect(safeKeys(risk)).toEqual(new Set(['2']));
    expect(blockedBy(risk, new Set(), '3').map(({ key }) => key)).toEqual(['1']);
    expect(toggle(risk, new Set(), '3')).toEqual(new Set());
    expect(toggle(risk, new Set(['1']), '3')).toEqual(new Set(['1', '2', '3']));
  });

  test('new problems are listed, old ones are not', () => {
    const base = changed(feature(), (draft) => {
      first(draft.agents).description = '';
    });
    const { problems } = outcomeOf(review(base, agent('a', { description: '' })), new Set(['1']));
    expect(problems.map(({ message }) => message)).toEqual([
      expect.stringContaining('Security reviewer'),
      ...problems.slice(1).map(() => expect.stringContaining('Security reviewer')),
    ]);
  });
});

describe('the message', () => {
  const own = { kind: 'own', text: 'Add a security review.' } as const;

  test('has the request, the project and the format', () => {
    const { text, flagged, isShortened } = buildMessage(feature(), own, { hide: true });
    expect(text).toContain('Add a security review.');
    expect(text).toContain('You plan software changes.');
    expect(text).toContain('"next":"approve"');
    expect(flagged).toEqual([]);
    expect(isShortened).toBe(false);
  });

  test('sends only the selection in full, but names the rest', () => {
    const all = buildMessage(feature(), own, { hide: true }).text;
    const { text } = buildMessage(feature(), own, { hide: true, selection: ['review'] });
    expect(text).not.toContain('You plan software changes.');
    expect(text).toContain('"name":"Planner"');
    expect(text.length).toBeLessThan(all.length);
  });

  test('stays within the limit, and says what is missing', () => {
    const big = changed(feature(), (draft) => {
      for (const item of draft.agents) item.role = 'Read the code. '.repeat(2000);
    });
    const { text, isShortened } = buildMessage(big, own, { hide: true });
    expect(text.length).toBeLessThanOrEqual(MAX_MESSAGE);
    expect(isShortened).toBe(true);
    expect(text).toContain(`${SHORTENED}: `);
  });

  test('flags secrets and internal addresses, and leaves their lines out', () => {
    const project = changed(feature(), (draft) => {
      first(draft.agents).role = 'Plan.\nUse https://wiki.acme.internal/plan\nDone.';
      first(draft.instructions).body = 'password: hunter2hunter2';
      draft.mcpServers.push({
        id: 'm',
        name: 'jira',
        connection: { type: 'http', url: 'https://jira.acme.internal' },
      });
    });
    const { text, flagged } = buildMessage(project, own, { hide: true });
    expect(flagged).toEqual([
      { where: 'Agent "Planner"', what: ['address'] },
      { where: expect.stringContaining('Instruction'), what: ['secret'] },
    ]);
    expect(text).toContain(`Plan.\\n${LEFT_OUT}\\nDone.`);
    expect(text).not.toMatch(/acme|hunter2/);
    const shown = buildMessage(project, own, { hide: false }).text;
    expect(shown).toContain('wiki.acme.internal');
    // How a server is reached is never needed.
    expect(shown).not.toContain('jira.acme');
  });

  test('flags the request itself', () => {
    const request = { kind: 'own', text: 'Read http://10.0.0.12/spec first' } as const;
    expect(buildMessage(feature(), request, { hide: true }).flagged).toEqual([
      { where: 'Your request', what: ['address'] },
    ]);
  });

  test('a correction lists each problem once', () => {
    expect(correctionMessage(['A.', 'B.', 'A.']).match(/^- /gm)).toHaveLength(2);
  });
});

describe('internal addresses', () => {
  test.each([
    'http://10.1.2.3/x',
    '192.168.0.4',
    'host 172.20.1.1.',
    'build.corp',
    'git.acme.internal:8080',
    'https://wiki/page',
    'http://jenkins:8080',
    '\\\\files\\share',
  ])('%s', (text) => expect(looksInternal(text)).toBe(true));
  test.each([
    'https://github.com/acme/app',
    'version 10.2.3',
    '172.40.1.1',
    '8.8.8.8',
    'http://localhost:3000',
    'src/**/*.local.ts',
    'the internal wiki',
    'a corporate rule',
    'C:\\Users\\me',
    'const x = a.b',
  ])('not %s', (text) => expect(looksInternal(text)).toBe(false));

  test('a key is taken out with all its lines', () => {
    const text = 'a\n-----BEGIN PRIVATE KEY-----\nMIIabc\nxyz\n-----END PRIVATE KEY-----\nb';
    expect(withoutSensitive(text)).toBe(`a\n${LEFT_OUT}\nb`);
    expect(withoutSensitive('password:\nabc12345')).toBe(LEFT_OUT);
  });
});
