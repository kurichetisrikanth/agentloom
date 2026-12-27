// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Project } from '../model/project.ts';
import { parseFrontmatter } from '../targets/copilot-harness/frontmatter.ts';
import { changed, first, loadExpected, loadFixture, straighten } from '../testing/fixtures.ts';
import { compile } from './compile.ts';

const feature = loadFixture('feature-delivery');
const triage = loadFixture('triage-bug');
const expectedFeature = loadExpected('feature-delivery');
const expectedTriage = loadExpected('triage-bug');
const featureLine = straighten(feature, ['plan', 'implement', 'review']);
const triageLine = straighten(triage, ['investigate', 'fix-plan']);

const output = (project: Project) =>
  Object.fromEntries(compile(project).files.map((file) => [file.path, file.content]));
const agentPath = (slug: string) => `.github/agents/${slug}.agent.md`;
const upTo = (text: string | undefined, mark: string) => text?.split(mark)[0];

describe('expected files', () => {
  it('matches every file that does not depend on the workflow', () => {
    const files = output(feature);
    for (const path of [
      '.github/instructions/typescript-tests.instructions.md',
      '.github/skills/feature-request/SKILL.md',
    ]) {
      expect(files[path]).toBe(expectedFeature[path]);
    }
    expect(output(triage)[agentPath('investigator')]).toBe(
      expectedTriage[agentPath('investigator')],
    );
  });

  it('matches triage-bug completely', () => {
    expect(compile(triage).problems).toEqual([]);
    expect(output(triage)).toEqual(expectedTriage);
  });

  it('creates the same set of files as expected', () => {
    expect(Object.keys(output(feature)).sort()).toEqual(Object.keys(expectedFeature).sort());
    expect(Object.keys(output(triageLine)).sort()).toEqual(Object.keys(expectedTriage).sort());
  });

  it('matches the Guided agents once the gate is taken out', () => {
    const files = output(featureLine);
    for (const slug of ['implementer', 'reviewer']) {
      const path = agentPath(slug);
      // Set only because of the Strict gate, which comes in Phase 5.
      const expected = expectedFeature[path]?.replace('disable-model-invocation: true\n', '');
      expect(files[path]).toBe(expected);
    }
    const planner = agentPath('planner');
    const ending = '# When you finish';
    expect(upTo(files[planner], ending)).toBe(upTo(expectedFeature[planner], ending));
    expect(files[planner]).toContain(
      'Tell the user: "Next: select the **Implementer** agent and send: `Implement the approved plan above.`"',
    );
  });

  it('matches the One command steps once the branches are taken out', () => {
    const path = '.github/skills/triage-bug/SKILL.md';
    const skill = output(triageLine)[path] ?? '';
    const expected = expectedTriage[path] ?? '';
    const part = (text: string, from: string, to: string) => text.split(from)[1]?.split(to)[0];
    expect(upTo(skill, '## Steps')).toBe(upTo(expected, '## Steps'));
    expect(part(skill, '### 1. Investigate', '### ')).toBe(
      part(expected, '### 1. Investigate', '### '),
    );
    expect(skill.split('### 2. Fix plan')[1]?.trim()).toBe(
      part(expected, '### 4. Fix plan', '### ')?.trim(),
    );
  });

  it('matches the run guide rows that do not depend on gates or branches', () => {
    const lines = new Set(output(featureLine)['AGENT-RUN-GUIDE.md']?.split('\n'));
    const missing = expectedFeature['AGENT-RUN-GUIDE.md']
      ?.split('## 4.')[0]
      ?.split('\n')
      .filter((line) => !lines.has(line));
    // The gate comes in Phase 5.
    expect(missing).toEqual(['| **Approval** | - | Check the plan (section 4) | - |']);
  });
});

it('matches the last section of the run guide', () => {
  const last = (text = '') => text.split('If something goes wrong')[1];
  expect(last(output(featureLine)['AGENT-RUN-GUIDE.md'])).toBe(
    last(expectedFeature['AGENT-RUN-GUIDE.md']),
  );
});

describe('safety', () => {
  it('never exports a workflow whose gate it cannot export', () => {
    const { files, problems } = compile(feature);
    const text = files.map((file) => file.content).join('\n');
    expect(problems).toEqual([expect.objectContaining({ id: 'LATER', level: 'warning' })]);
    expect(text).not.toContain('Implement the approved plan above.');
    expect(text).toContain('**The workflow is not included.**');
  });

  it('writes nothing except agents to the agents folder', () => {
    for (const project of [feature, featureLine, triage, triageLine]) {
      const agents = new Set(project.agents.map((agent) => agentPath(agent.slug)));
      const written = compile(project).files.map((file) => file.path);
      expect(written.filter((path) => path.startsWith('.github/agents/'))).toEqual([...agents]);
    }
  });

  it('puts repository-wide text in the merge file, never in copilot-instructions.md', () => {
    const project = changed(feature, (p) => {
      first(p.instructions).scope = { type: 'repository' };
    });
    const files = output(project);
    expect(files['.github/copilot-instructions.md']).toBeUndefined();
    expect(files['MERGE-copilot-instructions.md']).toMatch(
      /^<!-- agentloom:start feature-delivery -->\n## Coding standards\n[\s\S]+\n<!-- agentloom:end feature-delivery -->\n$/,
    );
    expect(files['AGENT-RUN-GUIDE.md']).toContain('MERGE-copilot-instructions.md');
  });

  it('writes nothing when there is an error', () => {
    const { files } = compile(changed(feature, (p) => (first(p.agents).role = '')));
    expect(files).toEqual([]);
  });
});

describe('determinism', () => {
  it.each([
    ['feature-delivery', feature],
    ['feature-delivery in a line', featureLine],
    ['triage-bug in a line', triageLine],
  ])('gives identical output twice for %s', (_, project) => {
    expect(compile(structuredClone(project))).toEqual(compile(project));
  });

  it('does not depend on the order of steps, lines or tools in the document', () => {
    const shuffled = changed(featureLine, (p) => {
      first(p.flows).nodes.reverse();
      first(p.flows).edges.reverse();
      for (const agent of p.agents) agent.tools.reverse();
    });
    expect(compile(shuffled)).toEqual(compile(featureLine));
  });
});

describe('text survives a write and re-parse', () => {
  const awkward = [
    `She said "it's: done" # not a comment`,
    '--- starts like frontmatter',
    '---',
    'line one\n---\nline two: yes',
    'Ship it 🚀👩🏽‍💻',
    'తెలుగు: పరీక్ష "కోట్"',
    '- [ ] {{name}} & *bold* | pipe',
    'true',
    '\\n is not a newline',
    'x '.repeat(200).trim(),
  ];
  it.each(awkward)('%j', (text) => {
    const project = changed(feature, (p) => {
      Object.assign(first(p.agents), { description: text, role: text });
      Object.assign(first(p.skills), { description: text, body: text, argumentHint: 'a: "b"' });
    });
    const files = output(project);
    const agent = parseFrontmatter(files[agentPath('planner')] ?? '');
    expect(agent.fields.description).toBe(text);
    expect(agent.fields.tools).toEqual(['read', 'search']);
    expect(agent.body.startsWith(`# Role\n\n${text}\n\n# Boundaries`)).toBe(true);
    const skill = parseFrontmatter(files['.github/skills/feature-request/SKILL.md'] ?? '');
    expect(skill.fields).toMatchObject({ description: text, 'argument-hint': 'a: "b"' });
    expect(skill.body.endsWith(`${text}\n`)).toBe(true);
  });

  it('uses Unix line endings', () => {
    const project = changed(feature, (p) => (first(p.agents).role = 'one\r\ntwo\r\n'));
    expect(output(project)[agentPath('planner')]).toContain('# Role\n\none\ntwo\n\n# Boundaries');
  });
});

describe('attachments', () => {
  const project = changed(featureLine, (p) => {
    p.skills.push({
      id: 'release',
      slug: 'release-notes',
      title: 'Release notes',
      kind: 'skill',
      description: 'Writes release notes.',
      body: 'Steps',
    });
    p.mcpServers.push({ id: 'jira', name: 'jira', connection: { type: 'existing' } });
    Object.assign(first(p.agents), {
      instructionIds: ['typescript-tests', 'coding-standards'],
      skillIds: ['release', 'feature-request'],
      mcp: [{ serverId: 'jira', tools: ['get_issue'] }],
    });
    p.agents[1]?.mcp.push({ serverId: 'jira', tools: '*' });
  });
  const files = output(project);
  const planner = files[agentPath('planner')] ?? '';

  it('writes shared instructions into each agent, in the chosen order', () => {
    expect(planner.indexOf('## TypeScript tests')).toBeLessThan(
      planner.indexOf('## Coding standards'),
    );
    expect(planner.indexOf('## TypeScript tests')).toBeGreaterThan(0);
    expect(files[agentPath('implementer')]).toContain('## Coding standards');
  });

  it('lists skills in the frontmatter, but writes prompts into the text', () => {
    expect(parseFrontmatter(planner).fields.skills).toEqual(['release-notes']);
    expect(planner).toContain("# Prompts\n\n## Feature request\n\nTurn the user's rough idea");
  });

  it('names MCP tools with their server', () => {
    expect(parseFrontmatter(planner).fields.tools).toEqual(['read', 'search', 'jira/get_issue']);
    expect(parseFrontmatter(files[agentPath('implementer')] ?? '').fields.tools).toContain(
      'jira/*',
    );
  });

  it('writes an empty tool list when an agent has no tools', () => {
    const none = output(changed(feature, (p) => (first(p.agents).tools = [])));
    expect(none[agentPath('planner')]).toContain('tools: []\n');
  });
});

describe('steps without an agent', () => {
  const guided = changed(featureLine, (p) => {
    const flow = first(p.flows);
    p.mcpServers.push({ id: 'jira', name: 'jira', connection: { type: 'existing' } });
    flow.nodes.push({
      id: 'note',
      type: 'mcp',
      serverId: 'jira',
      tool: 'comment',
      task: 'Post it.',
    });
    const edge = flow.edges.find((entry) => entry.from === 'plan');
    if (edge) edge.to = 'note';
    flow.edges.push({ id: 'extra', from: 'note', to: 'implement', kind: 'next' });
  });

  it('go into the agent before them in Guided mode', () => {
    const planner = output(guided)[agentPath('planner')];
    expect(planner).toContain('## Then: jira: comment\n\nUse the `jira/comment` tool.\n\nPost it.');
    expect(planner).toContain('select the **Implementer** agent');
  });

  it('warn when that agent does not have the tool', () => {
    expect(compile(guided).problems.map((problem) => problem.id)).toEqual(['MCP']);
    const enabled = changed(guided, (p) => {
      first(p.agents).mcp.push({ serverId: 'jira', tools: ['comment'] });
    });
    expect(compile(enabled).problems).toEqual([]);
  });

  it('ask for variables, and list placeholders in the run guide', () => {
    const project = changed(triageLine, (p) => {
      const step = first(p.flows).nodes.find((node) => node.id === 'fix-plan');
      if (step?.type === 'prompt') step.text = 'Plan {{ticket}} for {{TEAM_NAME}}.';
    });
    const files = output(project);
    const skill = files['.github/skills/triage-bug/SKILL.md'];
    expect(skill).toContain('## Information needed\n\n- `ticket`\n\n');
    expect(files['AGENT-RUN-GUIDE.md']).toContain('Placeholders to fill in: `{{TEAM_NAME}}`.');
  });
});

describe('workflows', () => {
  it('Coordinated mode is left out, and says so', () => {
    const { problems, files } = compile(
      changed(featureLine, (p) => (first(p.flows).mode = 'coordinated')),
    );
    expect(problems[0]?.message).toContain('Coordinated mode');
    expect(files.length).toBeGreaterThan(0);
  });

  it('an empty workflow is simply left out', () => {
    const { problems, files } = compile(straighten(feature, []));
    expect(problems).toEqual([]);
    expect(files.at(-1)?.content).toContain('## 3. Use the agents and skills');
  });
});

describe('branches', () => {
  /** Build > Tests pass? > (yes) Review > End, (no) Fix > Build, at most 2 times. */
  const loop = (mode: 'command' | 'guided') =>
    changed(featureLine, (p) => {
      const flow = first(p.flows);
      flow.mode = mode;
      flow.description = 'Builds.';
      flow.nodes = flow.nodes.filter((node) => node.id !== 'plan');
      flow.nodes.push(
        { id: 'check', type: 'decision', question: 'Do the tests pass?' },
        { id: 'fix', type: 'prompt', title: 'Causes', text: 'List the causes for {{suite}}.' },
      );
      flow.edges = [
        { id: '1', from: 'start', to: 'implement', kind: 'next' },
        { id: '2', from: 'implement', to: 'check', kind: 'next' },
        { id: '3', from: 'check', to: 'review', kind: 'branch', label: 'Yes' },
        {
          id: '4',
          from: 'check',
          to: 'fix',
          kind: 'branch',
          label: 'No',
          condition: 'a test fails.',
          maxAttempts: 2,
        },
        { id: '5', from: 'fix', to: 'implement', kind: 'next' },
        { id: '6', from: 'review', to: 'end', kind: 'next' },
      ];
    });

  it('states the limit of a loop in One command mode', () => {
    expect(compile(loop('command')).problems).toEqual([]);
    const text = output(loop('command'))['.github/skills/feature-delivery/SKILL.md'];
    expect(text).toContain(`### 2. Decision: Do the tests pass?

- **Yes**: go to step 3.
- **No**, a test fails: go to step 4. Do this at most 2 times. After that, stop and ask the user how to continue.

If no branch fits, stop and ask the user.

Say which branch you chose, and why, in one sentence.`);
    expect(text).toContain('Then go to step 1.');
  });

  it('gives an agent every possible next step in Guided mode', () => {
    expect(compile(loop('guided')).problems).toEqual([]);
    const files = output(loop('guided'));
    expect(files[agentPath('implementer')]?.split('# When you finish')[1]).toBe(`

Give the result under the heading "Handover". Then start at step 1 below and go only where a step sends you. Never start the next agent yourself.

## 1. Decision: Do the tests pass?

- **Yes**: stop. Tell the user: "Next: select the **Reviewer** agent and send: \`Review the changes above against the plan.\`".
- **No**, a test fails: go to step 2. Do this at most 2 times. After that, stop and ask the user how to continue.

If no branch fits, stop and ask the user.

Say which branch you chose, and why, in one sentence.

## 2. Causes

Fill in these values from the conversation, and ask for any that are missing: \`suite\`.

List the causes for {{suite}}.

Then do your task again, using what you found.
`);
    expect(files['AGENT-RUN-GUIDE.md']).toContain('| **Decision** | - | - |');
    expect(files['AGENT-RUN-GUIDE.md']).toContain('only the steps on the chosen path');
  });

  it('ignores a limit on a line that is not part of a loop', () => {
    const project = changed(triage, (p) => {
      const edge = first(p.flows).edges.find(({ id }) => id === 'e3');
      if (edge) edge.maxAttempts = 3;
    });
    expect(output(project)).toEqual(expectedTriage);
  });
});
