// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Project } from '../model/project.ts';
import { mergeInstructions } from '../targets/copilot-harness/instructions.ts';
import { parseFrontmatter } from '../targets/copilot-harness/read-markdown.ts';
import {
  changed,
  first,
  intoSubflow,
  loadExpected,
  loadFixture,
  straighten,
} from '../testing/fixtures.ts';
import { compile } from './compile.ts';
import { partSizes, sourceOf } from './linked.ts';

const feature = loadFixture('feature-delivery');
const triage = loadFixture('triage-bug');
const expectedFeature = loadExpected('feature-delivery');
const expectedTriage = loadExpected('triage-bug');
const featureLine = straighten(feature, ['plan', 'implement', 'review']);
const triageLine = straighten(triage, ['investigate', 'fix-plan']);

const output = (project: Project) =>
  Object.fromEntries(compile(project).files.map((file) => [file.path, file.content]));
/** Without hints, such as an agent that the changed workflow no longer uses. */
const important = (project: Project) =>
  compile(project).problems.filter(({ level }) => level !== 'info');
const agentPath = (slug: string) => `.github/agents/${slug}.agent.md`;

describe('expected files', () => {
  it('matches feature-delivery completely', () => {
    expect(compile(feature).problems).toEqual([]);
    expect(output(feature)).toEqual(expectedFeature);
  });

  it('matches triage-bug completely', () => {
    expect(compile(triage).problems).toEqual([]);
    expect(output(triage)).toEqual(expectedTriage);
  });
});

describe('safety', () => {
  it('never exports a workflow with a broken part', () => {
    const { files, problems } = compile(
      changed(intoSubflow(featureLine, ['review']), (p) => {
        const part = p.flows[1] ?? first(p.flows);
        part.nodes = part.nodes.filter((node) => node.id !== 'review');
        part.edges = [];
      }),
    );
    expect(problems).toContainEqual(expect.objectContaining({ id: 'V17', level: 'error' }));
    expect(files).toEqual([]);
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
    expect(compile(guided).problems.map((problem) => problem.id)).toEqual(['V24']);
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
    expect(important(loop('command'))).toEqual([]);
    const text = output(loop('command'))['.github/skills/feature-delivery/SKILL.md'];
    expect(text).toContain(`### 2. Decision: Do the tests pass?

- **Yes**: go to step 3.
- **No**, a test fails: go to step 4. Do this at most 2 times. After that, stop and ask the user how to continue.

If no branch fits, stop and ask the user.

Say which branch you chose, and why, in one sentence.`);
    expect(text).toContain('Then go to step 1.');
  });

  it('gives an agent every possible next step in Guided mode', () => {
    expect(important(loop('guided'))).toEqual([]);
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

Then do your task again, using what you learned.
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

describe('approvals', () => {
  const change = (update: (flow: Project['flows'][number], project: Project) => void) =>
    changed(feature, (p) => update(first(p.flows), p));
  const setGate = (flow: Project['flows'][number], values: object) =>
    Object.assign(flow.nodes.find((node) => node.id === 'approve') ?? {}, values);
  const ending = (project: Project, slug = 'planner') =>
    output(project)[agentPath(slug)]?.split('# When you finish')[1] ?? '';

  it('protects every agent after a Strict gate, and no other', () => {
    const files = output(feature);
    const isProtected = (slug: string) =>
      parseFrontmatter(files[agentPath(slug)] ?? '').fields['disable-model-invocation'];
    expect(['planner', 'implementer', 'reviewer'].map(isProtected)).toEqual([
      undefined,
      true,
      true,
    ]);
  });

  it('does not protect an agent that can also run without approval', () => {
    // Plan > Big change? > (yes) gate > Implementer, (otherwise) Implementer
    const project = change((flow) => {
      flow.nodes.push({ id: 'big', type: 'decision', question: 'Is it big?' });
      for (const edge of flow.edges) if (edge.id === 'e2') edge.to = 'big';
      flow.edges.push(
        { id: 'b1', from: 'big', to: 'approve', kind: 'branch', label: 'Yes' },
        { id: 'b2', from: 'big', to: 'implement', kind: 'branch', otherwise: true },
      );
    });
    expect(compile(project).problems).toEqual([]);
    expect(output(project)[agentPath('implementer')]).not.toContain('disable-model-invocation');
    expect(ending(project)).toContain(`## 2. Approval: Approve plan

Ask the user to check:

- The plan covers the whole request
- The list of files looks right
- Open questions are answered

Ask the user to approve or reject, then stop and wait for the answer. Never approve for the user.

- **Approved**: stop. Tell the user: "Next: select the **Implementer** agent and send: \`Implement the approved plan above.\`".
- **Rejected**: ask what to change, then do your task again, using what you learned. After 3 rejected plans, stop and ask the user to rewrite the request.`);
  });

  it('an Ask gate does not claim to enforce anything', () => {
    const project = change((flow) => setGate(flow, { strength: 'ask', checklist: [] }));
    const files = output(project);
    expect(files[agentPath('implementer')]).not.toContain('disable-model-invocation');
    expect(files['AGENT-RUN-GUIDE.md']).toContain(
      'Strength: **Ask**. Planner is told to stop and wait for you, but nothing enforces it.',
    );
    expect(files['AGENT-RUN-GUIDE.md']).not.toContain('Check that:');
    expect(ending(project)).not.toContain('Ask the user to check');
  });

  it.each([
    ['Approve the plan', 3, '3 rejected plans'],
    ['Approve changes', 1, '1 rejected change'],
    ['Approve strategy', 2, '2 rejections'],
    ['Budget is fine', 1, '1 rejection'],
    ['ఆమోదం', 2, '2 rejections'],
  ])('"%s" gives "%s" "%s"', (title, limit, text) => {
    const project = change((flow) => {
      setGate(flow, { title });
      for (const edge of flow.edges) if (edge.kind === 'rejected') edge.maxAttempts = limit;
    });
    expect(ending(project)).toContain(`After ${text}, stop and ask the user to rewrite`);
  });

  it('can end the workflow or go to another agent when rejected', () => {
    const rejectTo = (to: string) =>
      ending(
        change((flow) => {
          for (const edge of flow.edges) {
            if (edge.kind !== 'rejected') continue;
            edge.to = to;
            delete edge.maxAttempts;
          }
        }),
      );
    expect(rejectTo('end')).toContain('To reject, say so. The workflow then ends."');
    expect(rejectTo('review')).toContain('To reject, select the **Reviewer** agent and send:');
  });

  it('describes each of several gates in the run guide', () => {
    const project = change((flow) => {
      flow.nodes.push({
        id: 'ship',
        type: 'gate',
        title: 'Approve release',
        checklist: [],
        strength: 'ask',
      });
      for (const edge of flow.edges) if (edge.id === 'e6') edge.to = 'ship';
      flow.edges.push(
        { id: 's1', from: 'ship', to: 'end', kind: 'approved' },
        { id: 's2', from: 'ship', to: 'implement', kind: 'rejected', maxAttempts: 1 },
      );
    });
    expect(compile(project).problems).toEqual([]);
    const guide = output(project)['AGENT-RUN-GUIDE.md'];
    expect(guide).toContain('## 4. Approvals\n\n### Approve plan');
    expect(guide).toContain('### Approve release\n\nStrength: **Ask**. Reviewer is told');
    expect(guide).toContain(
      'To reject, select **Implementer** and say what to change. After 1 rejection,',
    );
    expect(ending(project, 'reviewer')).toContain('To approve, say so. The workflow is complete.');
  });

  it('asks in the chat in One command mode', () => {
    const project = change((flow) => {
      flow.mode = 'command';
      setGate(flow, { strength: 'ask' });
    });
    expect(compile(project).problems).toEqual([]);
    const files = output(project);
    expect(files['.github/skills/feature-delivery/SKILL.md']).toContain(
      `### 2. Approval: Approve plan`,
    );
    expect(files['.github/skills/feature-delivery/SKILL.md']).toContain(
      `- **Approved**: go to step 3.
- **Rejected**: ask what to change, then go to step 1. After 3 rejected plans, stop and ask the user to rewrite the request.`,
    );
    expect(files['AGENT-RUN-GUIDE.md']).toContain(
      '| 2. Approve plan | Copilot asks for your approval and waits | Check the plan (section 4), then approve or reject |',
    );
  });
});

describe('One command mode', () => {
  const skillOf = (project: Project, slug: string) =>
    output(project)[`.github/skills/${slug}/SKILL.md`] ?? '';
  const rule = (agents: string) =>
    `\n\nStart only these agents: ${agents}. Never start a general-purpose agent. Do not give another agent one of these names either.\n\n`;

  it('may start only the named agents, each named once, and says so before the steps', () => {
    const project = changed(feature, (p) => {
      const flow = first(p.flows);
      flow.mode = 'command';
      flow.nodes = flow.nodes.map((node) =>
        node.type === 'gate' ? { ...node, strength: 'ask' } : node,
      );
      const review = flow.nodes.find((node) => node.id === 'review');
      const plan = flow.nodes.find((node) => node.id === 'plan');
      if (review?.type === 'agent' && plan?.type === 'agent') review.agentId = plan.agentId;
    });
    const text = skillOf(project, 'feature-delivery');
    expect(text).toContain(rule('**Planner** and **Implementer**'));
    expect(text.indexOf('Start only these agents')).toBeLessThan(text.indexOf('## Steps'));
  });

  it('names agents inside a sub-flow too', () => {
    const text = skillOf(intoSubflow(triage, ['investigate']), 'triage-bug');
    expect(text).toContain(rule('**Investigator**'));
  });

  it('has no such rule when no step starts an agent', () => {
    const text = skillOf(straighten(triage, ['fix-plan']), 'triage-bug');
    expect(text).toContain('## Steps');
    expect(text).not.toContain('Start only these agents');
  });
});

describe('Coordinated mode', () => {
  const project = changed(feature, (p) => {
    const flow = first(p.flows);
    flow.mode = 'coordinated';
    flow.intro = 'Keep changes small.';
    p.mcpServers.push({ id: 'jira', name: 'jira', connection: { type: 'existing' } });
    flow.nodes = flow.nodes.map((node) =>
      node.type === 'gate'
        ? { ...node, strength: 'ask' }
        : node.id === 'review'
          ? { id: 'review', type: 'mcp', serverId: 'jira', tool: 'comment', task: 'Post it.' }
          : node,
    );
  });
  const files = output(project);
  const text = files[agentPath('feature-delivery-coordinator')] ?? '';

  it('writes a coordinator that may start only the named agents', () => {
    expect(important(project)).toEqual([]);
    expect(parseFrontmatter(text).fields).toEqual({
      name: 'Feature delivery coordinator',
      description: 'Plans, implements and reviews a feature, with approval before any change.',
      tools: ['read', 'search', 'agent', 'todo', 'jira/comment'],
      'disable-model-invocation': true,
    });
    expect(text).toContain(
      '- Start only these agents: **Planner** and **Implementer**. Never start a general-purpose agent.',
    );
    expect(text).toContain('# Rules for this workflow\n\nKeep changes small.');
    expect(text).toContain('### 2. Approval: Approve plan');
    expect(text).toContain('Never approve for the user.');
  });

  it('writes no workflow skill, and leaves the agents without next steps', () => {
    expect(files['.github/skills/feature-delivery/SKILL.md']).toBeUndefined();
    expect(files[agentPath('planner')]).not.toContain('# When you finish');
  });

  it('explains how to start it', () => {
    const guide = files['AGENT-RUN-GUIDE.md'];
    expect(guide).toContain('Select the **Feature delivery coordinator** agent');
    expect(guide).toContain('Strength: **Ask**. Copilot is told to stop');
  });
});

describe('handoff buttons', () => {
  const project = changed(feature, (p) => (p.target.handoff = 'tool'));
  const files = output(project);
  const tools = (slug: string) =>
    parseFrontmatter(files[agentPath(slug)] ?? '').fields.tools as string[];

  it('are given only to agents with a next agent, and keep the text', () => {
    expect(tools('planner')).toContain('request_agent_handoff');
    expect(tools('implementer')).toContain('request_agent_handoff');
    expect(tools('reviewer')).not.toContain('request_agent_handoff');
    const planner = files[agentPath('planner')];
    expect(planner).toContain(
      '`handoffs`: `label`: `Approve plan`, `agent`: `Implementer`, `prompt`: `Implement the approved plan above.`.',
    );
    expect(planner).toContain('Tell the user: "To approve, select the **Implementer** agent');
  });

  it('warn, and name the setting in the run guide', () => {
    expect(compile(project).problems.map(({ id }) => id)).toEqual(['V14']);
    expect(files['AGENT-RUN-GUIDE.md']).toContain('`chat.agentHost.handoffs.enabled`');
    const command = changed(triage, (p) => (p.target.handoff = 'tool'));
    expect(compile(command).problems).toEqual([]);
  });
});

describe('sub-flows', () => {
  const parts = (project: Project) => intoSubflow(project, ['fix-plan']);
  const skill = (project: Project) => output(project)['.github/skills/triage-bug/SKILL.md'] ?? '';

  it('join a Guided workflow, so the files are the same as without them', () => {
    const inside = intoSubflow(featureLine, ['implement', 'review']);
    expect(compile(inside).problems).toEqual([]);
    expect(output(inside)).toEqual(output(featureLine));
  });

  it('keep gates and rejections working in a Guided workflow', () => {
    const inside = intoSubflow(feature, ['plan']);
    expect(compile(inside).problems).toEqual([]);
    expect(output(inside)).toEqual(expectedFeature);
  });

  it('are nested steps in One command mode', () => {
    const project = changed(parts(triageLine), (p) => {
      Object.assign(p.flows[1] ?? {}, { description: 'Plans the fix.' });
    });
    expect(compile(project).problems).toEqual([]);
    const text = skill(project);
    expect(text).toContain('Then go to step 2.');
    expect(text).toContain(
      '### 2. Part\n\nPlans the fix.\n\nThis step has steps of its own. Start at step 2.1.\n\n#### 2.1. ',
    );
    expect(text).toContain('Then finish.');
  });

  it('continue after their last step, wherever they are used', () => {
    const project = changed(intoSubflow(triageLine, ['investigate']), (p) => {
      const flow = first(p.flows);
      flow.nodes.push({ id: 'again', type: 'subflow', flowId: 'part' });
      const next = flow.edges.find((edge) => edge.from === 'fix-plan');
      if (next) next.to = 'again';
      flow.edges.push({ id: 'again-next', from: 'again', to: 'end', kind: 'next' });
    });
    expect(compile(project).problems).toEqual([]);
    const text = skill(project);
    expect(text.match(/^#+ [\d.]+/gm)).toEqual([
      '### 1.',
      '#### 1.1.',
      '### 2.',
      '### 3.',
      '#### 3.1.',
    ]);
    expect(text.split('#### 1.1.')[1]?.split('### 2.')[0]).toContain('Then go to step 2.');
    expect(text.split('#### 3.1.')[1]).toContain('Then finish.');
  });

  it('are listed in the run guide', () => {
    const guide = output(parts(triageLine))['AGENT-RUN-GUIDE.md'] ?? '';
    expect(guide).toContain('| 2. Part | Its own steps follow | Wait |');
    expect(guide).toContain('| 2.1. ');
  });
});

describe('groups', () => {
  it('have no effect on the files', () => {
    const grouped = changed(feature, (p) => {
      const flow = first(p.flows);
      flow.groups = [{ id: 'g', title: 'Work', collapsed: true }];
      for (const node of flow.nodes) if (node.type === 'agent') node.groupId = 'g';
    });
    expect(output(grouped)).toEqual(expectedFeature);
  });
});

describe('links to the canvas', () => {
  const linesOf = (project: Project, path: string, id: string) => {
    const file = compile(project).preview.find((item) => item.path === path);
    if (!file) throw new Error(`No file ${path}`);
    return file.content.split('\n').filter((_, i) => sourceOf(file, i)?.id === id);
  };

  it('never change a file', () => {
    for (const project of [feature, triage, featureLine, triageLine]) {
      const { files, preview } = compile(project);
      expect(preview.map(({ path, content }) => ({ path, content }))).toEqual(files);
    }
  });

  it('find attached instructions, the task and the gate in an agent file', () => {
    const instruction = first(feature.instructions).id;
    expect(linesOf(feature, agentPath('implementer'), instruction)[0]).toBe('## Coding standards');
    expect(linesOf(feature, agentPath('planner'), 'plan')).toEqual([
      "Create an implementation plan for the user's feature request.",
    ]);
    const gate = linesOf(feature, agentPath('planner'), 'approve');
    expect(gate[0]).toBe('1. Give the result under the heading "Handover".');
    expect(gate).toHaveLength(8);
    expect(linesOf(feature, agentPath('planner'), 'planner')).toContain('# Role');
  });

  it('find steps in a workflow skill and in the run guide', () => {
    const skill = linesOf(triage, '.github/skills/triage-bug/SKILL.md', 'investigate');
    expect(skill[0]).toMatch(/^### 1\. /);
    expect(linesOf(feature, 'AGENT-RUN-GUIDE.md', 'review')).toEqual([
      expect.stringContaining('| 3 | **Reviewer** |'),
    ]);
    expect(linesOf(feature, 'AGENT-RUN-GUIDE.md', 'approve')).toContain(
      '## 4. Approval: Approve plan',
    );
  });

  it('say which part takes the most space, and add up to the whole file', () => {
    const file = compile(feature).preview.find((item) => item.path === agentPath('reviewer'));
    if (!file) throw new Error('No file');
    const sizes = partSizes(file);
    expect(sizes.reduce((sum, { size }) => sum + size, 0)).toBe(file.content.length);
    expect(sizes.map(({ at }) => at?.list)).toContain('instructions');
  });

  it('are kept while an error blocks export', () => {
    const { files, preview } = compile(changed(feature, (p) => (first(p.agents).role = '')));
    expect(files).toEqual([]);
    expect(preview.length).toBeGreaterThan(0);
  });
});

describe('.mcp.json', () => {
  const project = changed(feature, (p) => {
    p.target.includeMcpJson = true;
    p.mcpServers.push(
      { id: 'a', name: 'atWork', connection: { type: 'existing' } },
      {
        id: 'b',
        name: 'tracker',
        connection: {
          type: 'command',
          command: 'npx',
          args: ['-y', 'x'],
          env: { API_TOKEN: '${API_TOKEN}' },
        },
      },
      { id: 'c', name: 'docs', connection: { type: 'http', url: 'https://example.com/mcp' } },
    );
  });

  it('has only the servers that are not set up at work', () => {
    const files = output(project);
    expect(JSON.parse(files['.mcp.json'] ?? '')).toEqual({
      mcpServers: {
        tracker: {
          type: 'stdio',
          command: 'npx',
          args: ['-y', 'x'],
          env: { API_TOKEN: '${API_TOKEN}' },
          tools: ['*'],
        },
        docs: { type: 'http', url: 'https://example.com/mcp', tools: ['*'] },
      },
    });
    const guide = files['AGENT-RUN-GUIDE.md'];
    expect(guide).toContain('copy the `.github` folder and `.mcp.json` into the root');
    expect(guide).toContain('add the entries under `mcpServers`');
    expect(guide).toContain('before you start VS Code: `API_TOKEN`.');
  });

  it('links each server to its lines', () => {
    const file = compile(project).preview.find(({ path }) => path === '.mcp.json');
    if (!file) throw new Error('No file');
    const rows = file.content.split('\n');
    expect(sourceOf(file, rows.indexOf('    "docs": {'))?.id).toBe('c');
    expect(sourceOf(file, rows.indexOf('    "docs": {') - 1)?.id).toBe('b');
  });

  it('is left out by default', () => {
    const off = changed(project, (p) => (p.target.includeMcpJson = false));
    expect(output(off)['.mcp.json']).toBeUndefined();
  });
});

describe('steps at work', () => {
  it('give the exact messages of a Guided workflow', () => {
    const { steps } = compile(feature);
    expect(steps.map(({ title }) => title)).toEqual([
      expect.stringMatching(/^Optional: /),
      expect.stringMatching(/^1\. /),
      'Approval: Approve plan',
      expect.stringMatching(/^2\. /),
      expect.stringMatching(/^3\. /),
    ]);
    expect(steps[0]?.send).toBe('/feature-request ');
    expect(steps[1]).toMatchObject({ select: 'Planner', note: 'Send: Your feature request' });
    expect(steps[1]?.send).toBeUndefined();
    expect(steps[2]?.note).toBe(
      'To approve, continue with Implementer. To reject, stay with Planner and say what to change.',
    );
    expect(steps[3]).toMatchObject({
      select: 'Implementer',
      send: 'Implement the approved plan above.',
    });
    // The guide and these steps can never disagree.
    const guide = output(feature)['AGENT-RUN-GUIDE.md'];
    for (const { send } of steps.slice(3)) expect(guide).toContain(`\`${send}\``);
  });

  it('start with the command of a One command workflow', () => {
    const { steps } = compile(triage);
    expect(steps[0]).toMatchObject({ title: 'Start the workflow', send: '/triage-bug ' });
  });

  it('start with the coordinator of a Coordinated workflow', () => {
    const { steps } = compile(changed(featureLine, (p) => (first(p.flows).mode = 'coordinated')));
    expect(steps[1]).toMatchObject({ select: 'Feature delivery coordinator' });
  });
});

describe('merging copilot-instructions.md', () => {
  const block = '<!-- agentloom:start p -->\n## New\n<!-- agentloom:end p -->\n';
  const text = (existing: string) => {
    const result = mergeInstructions(existing, block);
    return result.ok ? result.text : result.problem;
  };

  it('adds the block below what is there', () => {
    expect(text('')).toBe(block);
    expect(text('# Mine\n')).toBe(`# Mine\n\n${block}`);
    expect(text('# Mine')).toBe(`# Mine\n\n${block}`);
  });

  it('replaces only an older block, and changes nothing the second time', () => {
    const old = '# Mine\n\n<!-- agentloom:start p -->\nold\n<!-- agentloom:end p -->\n\n# After';
    const merged = `# Mine\n\n${block}\n# After`;
    expect(text(old)).toBe(merged);
    expect(mergeInstructions(merged, block)).toMatchObject({ change: 'none', text: merged });
  });

  it('keeps Windows line endings and blocks of other projects', () => {
    const other = '<!-- agentloom:start q -->\r\nx\r\n<!-- agentloom:end q -->\r\n';
    expect(text(other)).toBe(`${other}\r\n${block.replace(/\n/g, '\r\n')}`);
  });

  it.each([
    '<!-- agentloom:start p -->',
    '<!-- agentloom:end p -->\n<!-- agentloom:start p -->',
    `${block}${block}`,
  ])('refuses markers that do not match: %j', (existing) => {
    expect(mergeInstructions(existing, block).ok).toBe(false);
  });
});
