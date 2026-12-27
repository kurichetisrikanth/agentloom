// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compile } from '../../compile/compile.ts';
import type { Project } from '../../model/project.ts';
import type { OutputFile } from '../../problems.ts';
import { changed, first, loadFixture, straighten } from '../../testing/fixtures.ts';
import { belongsTo, type Found, type ImportOptions, importFiles } from './import.ts';

const feature = loadFixture('feature-delivery');
const triage = loadFixture('triage-bug');

const ids = () => {
  let n = 0;
  return () => `new-${n++}`;
};
const read = (files: OutputFile[], options: Partial<ImportOptions> = {}) =>
  importFiles(files, { newId: ids(), ...options });
const file = (path: string, ...rows: string[]): OutputFile => ({ path, content: rows.join('\n') });
const projectFile = (project: Project) =>
  file('agentloom.project.json', JSON.stringify(project, null, 2));
const exported = (project: Project) =>
  compile(project).preview.map(({ path, content }) => ({ path, content }));
const contentOf = (project: Project, path: string) =>
  exported(project).find((item) => item.path === path)?.content;
const entry = (found: Found[], path: string): Found => {
  const item = found.find((other) => other.path === path);
  if (!item) throw new Error(`No ${path}`);
  return item;
};
const edited = (files: OutputFile[], path: string, from: string, to: string) => {
  if (!files.some((item) => item.path === path && item.content.includes(from))) {
    throw new Error(`"${from}" is not in ${path}`);
  }
  return files.map((item) =>
    item.path === path ? { path, content: item.content.replace(from, to) } : item,
  );
};
const agent = (slug: string) => `.github/agents/${slug}.agent.md`;
const GUIDE = 'AGENT-RUN-GUIDE.md';

/** Everything the export can write in one project. */
const full = changed(feature, (p) => {
  p.target.includeMcpJson = true;
  p.instructions.push(
    { id: 'tone', slug: 'tone', title: 'Tone', body: 'Be brief.', scope: { type: 'repository' } },
    {
      id: 'lang',
      slug: 'lang',
      title: 'Language',
      body: 'Use English.\n\n```md\n## Not a title\n```',
      scope: { type: 'repository' },
    },
  );
  p.skills.push({
    id: 'notes',
    slug: 'release-notes',
    title: 'Release notes',
    kind: 'skill',
    description: 'Writes: notes',
    body: 'Steps for {{version}}',
  });
  first(p.skills).body = 'Shape {{idea}} into a request.';
  p.mcpServers.push(
    {
      id: 'gh',
      name: 'github',
      connection: {
        type: 'command',
        command: 'npx',
        args: ['-y', 'x'],
        env: { TOKEN: '${TOKEN}' },
      },
    },
    {
      id: 'docs',
      name: 'docs',
      connection: { type: 'http', url: 'https://example.com/mcp' },
      extra: { headers: { 'X-Key': '${KEY}' }, tools: ['find'] },
    },
    { id: 'jira', name: 'jira', connection: { type: 'existing' } },
  );
  const implementer = p.agents[1] ?? first(p.agents);
  implementer.skillIds = ['feature-request', 'notes'];
  implementer.mcp = [
    { serverId: 'gh', tools: '*' },
    { serverId: 'jira', tools: ['get', 'list'] },
  ];
  implementer.model = 'Some model';
  implementer.otherTools = ['search/codebase'];
  implementer.extra = { hooks: { Stop: [{ command: './check.sh' }] }, 'user-invocable': true };
});

describe('round trip', () => {
  const coordinated = changed(triage, (p) => (first(p.flows).mode = 'coordinated'));
  const buttons = changed(full, (p) => (p.target.handoff = 'tool'));
  const cases: [string, Project][] = [
    ['feature-delivery', feature],
    ['triage-bug', triage],
    ['every kind of file', full],
    ['handoff buttons', buttons],
    ['a coordinator', coordinated],
    ['a straight line', straighten(feature, ['plan', 'implement', 'review'])],
  ];

  it.each(cases)('gives identical files with the project file: %s', (_, project) => {
    const { project: again, found, from } = read([...exported(project), projectFile(project)]);
    expect(from).toBe('file');
    expect(exported(again)).toEqual(exported(project));
    expect(found.filter(({ status }) => !['same', 'new'].includes(status))).toEqual([]);
  });

  it.each(cases)('gives identical files from Markdown alone: %s', (_, project) => {
    const { project: again, found } = read(exported(project));
    expect(found.filter(({ status }) => status === 'failed')).toEqual([]);
    const without = (files: OutputFile[]) =>
      Object.fromEntries(
        files.filter(({ path }) => path !== GUIDE).map((f) => [f.path, f.content]),
      );
    // The run guide is written for the workflow, which only the project file has.
    expect(without(exported(again))).toEqual(without(exported(project)));
    expect(without(exported(read(exported(again)).project))).toEqual(without(exported(project)));
  });

  it('gives the text of an agent back to its own fields', () => {
    const line = changed(
      feature,
      (p) =>
        (first(p.flows).nodes = first(p.flows).nodes.filter(
          ({ type }) => type === 'start' || type === 'end',
        )),
    );
    first(line.flows).edges = [{ id: 'e', from: 'start', to: 'end', kind: 'next' }];
    const { project } = read(exported(line));
    const [a, b] = [project.agents[0], line.agents[1]];
    expect(a).toMatchObject({
      slug: 'implementer',
      role: b?.role,
      boundaries: b?.boundaries,
      outputFormat: b?.outputFormat,
    });
    // Used by two agents, but it is one item.
    expect(project.instructions.filter(({ title }) => title === 'Coding standards')).toHaveLength(
      1,
    );
  });

  it('reads Windows line endings and a byte order mark', () => {
    const files = exported(feature).map(({ path, content }) => ({
      path,
      content: `\uFEFF${content.replaceAll('\n', '\r\n')}`,
    }));
    const { project, found } = read([...files, projectFile(feature)]);
    expect(found.filter(({ status }) => status === 'changed')).toEqual([]);
    expect(project).toEqual(feature);
  });
});

describe('edits made at work', () => {
  const files = [...exported(full), projectFile(full)];
  const edit = (path: string, from: string, to: string, options = {}) => {
    const changedFiles = edited(files, path, from, to);
    const result = read(changedFiles, options);
    return {
      ...result,
      entry: entry(result.found, path),
      text: changedFiles.find((f) => f.path === path)?.content,
    };
  };

  it.each([
    ['role', agent('planner'), 'You plan software changes.', 'You plan with care.'],
    ['boundaries', agent('planner'), '- Do not create', '- Never create'],
    ['task', agent('planner'), 'Create an implementation plan for', 'Write a plan for'],
    ['output format', agent('planner'), '5. Risks and open questions', '5. Risks'],
    ['name of a field', agent('planner'), 'description: Creates an', 'description: Writes an'],
    ['tools', agent('reviewer'), '  - search\n', '  - search\n  - web\n  - jira/get\n'],
    ['model', agent('implementer'), 'model: Some model', 'model: Other'],
    ['unknown field', agent('implementer'), './check.sh', './other.sh'],
    ['new unknown field', agent('planner'), 'tools:', 'color: blue\ntools:'],
    ['skill', '.github/skills/release-notes/SKILL.md', 'Steps for', 'All steps for'],
    ['prompt', '.github/skills/feature-request/SKILL.md', 'Shape', 'Turn'],
    [
      'pattern',
      '.github/instructions/typescript-tests.instructions.md',
      '**/*.test.ts',
      '**/*.{test,spec}.ts',
    ],
    ['project instructions', 'MERGE-copilot-instructions.md', 'Be brief.', 'Be kind.'],
    ['server', '.mcp.json', 'https://example.com/mcp', 'https://example.com/v2'],
  ])('takes a changed %s', (_, path, from, to) => {
    const { project, entry: item, text } = edit(path, from, to);
    expect(item.status).toBe('changed');
    if (path === agent('planner') && to.startsWith('color')) {
      // The new field moves below the known ones, which changes nothing for Copilot.
      expect(project.agents[0]?.extra).toEqual({ color: 'blue' });
    } else expect(contentOf(project, path)).toBe(text);
    // The workflow is still there.
    expect(project.flows).toHaveLength(1);
    expect(first(project.flows).nodes).toHaveLength(6);
  });

  it('changes nothing for a file the user leaves out', () => {
    const path = agent('planner');
    const { project, entry: item } = edit(path, 'You plan', 'You draw', { skip: new Set([path]) });
    expect(item).toMatchObject({ status: 'changed', skipped: true });
    expect(project).toEqual(full);
  });

  it('says which lines could not be taken', () => {
    const { project, entry: item } = edit(
      agent('planner'),
      'Stop. Do not start',
      'Halt. Do not start',
    );
    expect(project).toEqual(full);
    expect(item.rest?.before).toContain('Stop. Do not start');
    expect(item.rest?.after).toContain('Halt. Do not start');
  });

  it('names the other agents when a shared instruction changes', () => {
    const {
      project,
      found,
      entry: item,
    } = edit(agent('implementer'), '- Do not add a dependency', '- Never add a dependency');
    expect(item.notes.join()).toContain('it also changes for Reviewer');
    expect(contentOf(project, agent('reviewer'))).toContain('Never add a dependency');
    expect(entry(found, agent('reviewer')).rest).toBeDefined();
  });

  it('can bring the edit into the open project without a project file', () => {
    const plain = edited(exported(feature), agent('planner'), 'You plan', 'You carefully plan');
    expect(belongsTo(feature, plain)).toBe(true);
    expect(belongsTo(triage, plain)).toBe(false);
    const { project, from } = read(plain, { into: feature });
    expect(from).toBe('open');
    expect(project).toEqual(
      changed(feature, (p) => {
        first(p.agents).role = first(p.agents).role.replace('You plan', 'You carefully plan');
      }),
    );
  });

  it('lists files that are gone, and keeps their items', () => {
    const { project, missing } = read(files.filter(({ path }) => path !== agent('reviewer')));
    expect(missing).toEqual([agent('reviewer')]);
    expect(project.agents).toHaveLength(3);
  });

  it('reads the block out of the real copilot-instructions.md', () => {
    const block = contentOf(full, 'MERGE-copilot-instructions.md') ?? '';
    const live = file(
      '.github/copilot-instructions.md',
      '# Ours',
      '',
      block.replace('Be brief.', 'Be kind.'),
    );
    const { project, found } = read([live], { into: full });
    expect(project.instructions.find(({ id }) => id === 'tone')?.body).toBe('Be kind.');
    expect(project.instructions).toHaveLength(full.instructions.length);
    expect(entry(found, live.path)).toMatchObject({ status: 'changed' });
  });
});

describe('files from other places', () => {
  it('keeps the text and the unknown fields of an agent', () => {
    const { project, found } = read([
      file(
        'repo-main/.github/agents/Helper Bot.md',
        '---',
        "description: 'Helps: a lot'",
        "tools: ['Grep', 'shell', 'search/codebase', 'github/*', 'github/get', 'vscode/askQuestions']",
        'model: [A, B]',
        'handoffs: [{ label: Next, agent: other }]',
        'infer: false',
        'target: vscode',
        '---',
        '# Helper',
        '',
        'Do *this*.',
        '',
        '# Output format',
        '',
        'Short.',
      ),
    ]);
    const [helper] = project.agents;
    expect(helper).toMatchObject({
      slug: 'Helper Bot',
      name: 'Helper Bot',
      description: 'Helps: a lot',
      tools: ['search', 'execute'],
      otherTools: ['search/codebase', 'vscode/askQuestions'],
      role: '# Helper\n\nDo *this*.\n\n# Output format\n\nShort.',
      extra: { model: ['A', 'B'], target: 'vscode', 'disable-model-invocation': true },
    });
    expect(helper?.mcp).toEqual([{ serverId: first(project.mcpServers).id, tools: '*' }]);
    const text = contentOf(project, '.github/agents/Helper Bot.agent.md') ?? '';
    expect(text).toContain('---\n# Helper\n\nDo *this*.\n\n# Output format\n\nShort.\n');
    expect(text).not.toContain('handoffs');
    const notes = first(found).notes.join('\n');
    expect(notes).toContain('handoffs ([{"label":"Next","agent":"other"}])');
    expect(notes).toContain('Delete .github/agents/Helper Bot.md');
  });

  it('treats an agent without tools as one that can use everything', () => {
    const { project } = read([file(agent('a'), '---', 'description: x', '---', 'Hi')]);
    expect(project.agents[0]).toMatchObject({ tools: [], otherTools: ['*'], role: 'Hi' });
    expect(compile(project).problems).toContainEqual(expect.objectContaining({ id: 'V10' }));
  });

  it('turns an old prompt file into a command and lists what was lost', () => {
    const { project, found } = read([
      file(
        '.github/prompts/New Thing.prompt.md',
        '---',
        'agent: plan',
        'model: GPT',
        'tools: [read]',
        'argument-hint: [name]',
        '---',
        'Make ${input:NAME:a name} from ${selection}.',
      ),
    ]);
    expect(project.skills[0]).toMatchObject({
      slug: 'new-thing',
      kind: 'prompt',
      body: 'Make {{name}} from ${selection}.',
      argumentHint: '[name]',
    });
    const [item] = found;
    expect(item?.converted).toBe(true);
    const notes = item?.notes.join('\n');
    expect(notes).toContain('agent (plan); model (GPT); tools (["read"])');
    expect(notes).toContain('${selection}');
    expect(notes).toContain('Delete .github/prompts/New Thing.prompt.md');
  });

  it('marks a skill without a file as existing at work', () => {
    const { project } = read([
      file(agent('a'), '---', 'description: x', 'tools: []', 'skills: [deploy]', '---', 'Hi'),
    ]);
    expect(project.skills[0]).toMatchObject({ slug: 'deploy', existing: true });
  });

  it('reads a chosen .github folder, a loose file and a subfolder', () => {
    const paths = ['.github', ''].map((root) => `${root && 'x/'}agents/a.agent.md`);
    for (const path of paths) {
      expect(read([file(path, '---', 'tools: []', '---', 'Hi')]).project.agents[0]?.slug).toBe('a');
    }
    expect(read([file('b.agent.md', 'Hi')]).project.agents[0]?.slug).toBe('b');
    const { found } = read([
      file(
        '.github/instructions/web/css.instructions.md',
        '---',
        'applyTo: "**/*.css"',
        '---',
        'x',
      ),
    ]);
    expect(first(found).notes.join()).toContain(
      'Delete .github/instructions/web/css.instructions.md',
    );
  });

  it('matches a single file with the item it came from', () => {
    const plain = edited(exported(feature), agent('planner'), 'You plan', 'You draw');
    const one = {
      path: 'planner.agent.md',
      content: plain.find(({ path }) => path === agent('planner'))?.content ?? '',
    };
    expect(belongsTo(feature, [one])).toBe(true);
    const { project, found } = read([one], { into: feature });
    expect(entry(found, one.path)).toMatchObject({ status: 'changed' });
    expect(project.agents).toHaveLength(3);
  });

  it('leaves out files that are not in the .github folder of the project', () => {
    const { found } = read([
      file('repo/.github/agents/a.agent.md', 'Hi'),
      file('repo/samples/b.agent.md', 'No'),
      file('repo/samples/.github/agents/c.agent.md', 'No'),
      file('repo/node_modules/x/.github/agents/d.agent.md', 'No'),
      file('repo-other/.github/agents/e.agent.md', 'No'),
    ]);
    expect(found.map(({ path }) => path)).toEqual(['repo/.github/agents/a.agent.md']);
  });

  it('imports the text of a project that never used AgentLoom', () => {
    const live = file(
      '.github/copilot-instructions.md',
      '# Our rules',
      '',
      '## Style',
      '',
      'Tabs.',
    );
    const { project } = read([live], { name: 'Shop' });
    expect(project.name).toBe('Shop');
    expect(project.instructions).toEqual([
      expect.objectContaining({
        title: 'Copilot instructions',
        body: '# Our rules\n\n## Style\n\nTabs.',
        scope: { type: 'repository' },
      }),
    ]);
  });
});

describe('safety', () => {
  const good = file(agent('good'), '---', 'description: x', 'tools: []', '---', 'Hi');

  it.each([
    ['open settings', agent('bad'), '---\nname: x\nHello', 'no closing ---'],
    [
      'a colon without quotes',
      agent('bad'),
      '---\nname: x\ndescription: Use when: asked\n---\nHi',
      'Line 3',
    ],
    ['a list as settings', agent('bad'), '---\n- a\n---\nHi', 'must have settings'],
    ['a loop', agent('bad'), '---\na: &x [*x]\n---\nHi', 'cannot be read'],
    ['broken JSON', '.mcp.json', '{ "mcpServers": ', 'not valid JSON'],
    ['the old MCP format', '.mcp.json', '{ "servers": {} }', 'older format'],
    ['a broken project', 'agentloom.project.json', '{ "schemaVersion": 1 }', 'read without it'],
    ['a project that is not JSON', 'agentloom.project.json', '<html>', 'not valid JSON'],
  ])('reports %s and reads the rest', (_, path, content, message) => {
    const { project, found } = read([{ path, content }, good]);
    expect(entry(found, path).status).toBe('failed');
    expect(entry(found, path).notes.join(' ')).toContain(message);
    expect(project.agents.map(({ slug }) => slug)).toEqual(['good']);
  });

  it('never changes the open project itself', () => {
    const copy = structuredClone(feature);
    read(edited(exported(feature), agent('planner'), 'You plan', 'X'), { into: feature });
    expect(feature).toEqual(copy);
  });

  it('never keeps a secret of a server', () => {
    const text = JSON.stringify({
      mcpServers: {
        a: { command: 'x', env: { API_KEY: 'hunter', MAX_TOKENS: 4000, URL: 'https://a.b' } },
        b: { type: 'http', url: 'https://a.b', headers: { Authorization: 'Bearer abc' } },
        c: { command: 'x', args: ['--token=abc12345678'] },
        'd e': { command: 'x' },
      },
    });
    const { project, found } = read([file('.mcp.json', text)]);
    const all = JSON.stringify(project);
    for (const secret of ['hunter', 'Bearer', 'abc12345678']) expect(all).not.toContain(secret);
    expect(project.mcpServers).toMatchObject([
      {
        name: 'a',
        connection: { env: { API_KEY: '${API_KEY}', MAX_TOKENS: '4000', URL: 'https://a.b' } },
      },
      { name: 'b', extra: { headers: { Authorization: '${AUTHORIZATION}' } } },
      { name: 'c', connection: { type: 'existing' } },
    ]);
    expect(first(found).notes.join()).toContain('Server "d e"');
  });

  it('blocks an imported tool it does not know before a Strict gate', () => {
    const project = changed(feature, (p) => (first(p.agents).otherTools = ['runCommands']));
    expect(compile(project).problems).toContainEqual(expect.objectContaining({ id: 'V09' }));
  });

  it('warns when a workflow starts an agent that only the user can start', () => {
    const project = changed(
      triage,
      (p) => (first(p.agents).extra = { 'disable-model-invocation': true }),
    );
    expect(compile(project).problems.map(({ id }) => id)).toContain('V25');
    expect(
      compile(
        changed(feature, (p) => (first(p.agents).extra = { 'disable-model-invocation': true })),
      ).problems,
    ).toEqual([]);
  });
});
