// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compile } from '../compile/compile.ts';
import { parseProject } from '../model/parse.ts';
import type { Project } from '../model/project.ts';
import { fileNameProblem, serverNameProblem } from '../targets/copilot-harness/names.ts';
import { first } from '../testing/fixtures.ts';
import {
  type At,
  changeScope,
  moveUp,
  readField,
  savePrompt,
  setField,
  setMode,
  setServerTools,
  setTarget,
  setTool,
  update,
} from './fields.ts';
import { mainFlow } from './flow.ts';
import { addStep, attach, deleteItem, detach, newProject, placeInstruction } from './items.ts';

let count = 0;
const newId = () => `n${++count}`;
const valid = (project: Project) => {
  const result = parseProject(structuredClone(project));
  expect(result.ok ? [] : result.errors).toEqual([]);
};
const textOf = (project: Project) =>
  compile(project)
    .files.map((file) => `${file.path}\n${file.content}`)
    .join('\n');

/** Two agents that share one instruction, a skill, an MCP server, and one step of every kind. */
function full() {
  let project = newProject('p');
  const step = (kind: 'agent' | 'prompt' | 'skill' | 'mcp') => {
    const end = mainFlow(project).edges.find((edge) => edge.to === 'end');
    const added = addStep(project, { kind }, { edgeId: end?.id ?? '' }, newId);
    project = added.project;
    return { list: 'steps', id: added.id } as At;
  };
  const steps = {
    agent: step('agent'),
    agent2: step('agent'),
    prompt: step('prompt'),
    skill: step('skill'),
    mcp: step('mcp'),
  };
  const [a = '', b = ''] = project.agents.map((agent) => agent.id);
  project = attach(project, a, { kind: 'instruction' }, newId);
  const shared = first(project.instructions).id;
  project = attach(project, b, { kind: 'instruction', id: shared }, newId);
  project = attach(project, a, { kind: 'skill' }, newId);
  project = attach(project, a, { kind: 'mcp' }, newId);
  const at = {
    agent: { list: 'agents', id: a } as At,
    agent2: { list: 'agents', id: b } as At,
    instruction: { list: 'instructions', id: shared } as At,
    skill: { list: 'skills', id: first(project.skills).id } as At,
    attachedSkill: { list: 'skills', id: project.skills[1]?.id ?? '' } as At,
    server: { list: 'mcpServers', id: first(project.mcpServers).id } as At,
    flow: { list: 'flows', id: 'main' } as At,
  };
  const set = (where: At, field: string, text: string) => {
    project = setField(project, where, field, text);
  };
  for (const where of [at.agent, at.agent2]) {
    set(where, 'description', 'Does things.');
    set(where, 'role', 'You do things.');
  }
  for (const where of [at.skill, at.attachedSkill]) {
    set(where, 'description', 'A skill.');
    set(where, 'body', 'Skill text.');
  }
  set(at.instruction, 'body', 'Rules.');
  set(at.flow, 'description', 'A workflow.');
  return { project, at, steps };
}

describe('every field that affects the output', () => {
  const guided = (project: Project) => setMode(project, 'guided');
  const pattern = (project: Project) =>
    changeScope(project, first(project.instructions).id, { type: 'files', applyTo: 'a/**' });
  const command = (project: Project) =>
    update(project, { list: 'skills', id: first(project.skills).id }, { kind: 'prompt' });
  const same = (project: Project) => project;

  type Case = [
    string,
    (x: ReturnType<typeof full>) => At,
    string,
    ((project: Project) => Project)?,
  ];
  const cases: Case[] = [
    ['agent', (x) => x.at.agent, 'name'],
    ['agent', (x) => x.at.agent, 'slug'],
    ['agent', (x) => x.at.agent, 'description'],
    ['agent', (x) => x.at.agent, 'role'],
    ['agent', (x) => x.at.agent, 'boundaries'],
    ['agent', (x) => x.at.agent, 'outputFormat'],
    ['agent', (x) => x.at.agent, 'model'],
    ['agent step', (x) => x.steps.agent, 'title'],
    ['agent step', (x) => x.steps.agent, 'task'],
    ['agent step', (x) => x.steps.agent, 'expect'],
    ['agent step', (x) => x.steps.agent2, 'sendMessage', guided],
    ['agent step', (x) => x.steps.agent2, 'closing', guided],
    ['prompt step', (x) => x.steps.prompt, 'title'],
    ['prompt step', (x) => x.steps.prompt, 'text'],
    ['prompt step', (x) => x.steps.prompt, 'expect'],
    ['skill step', (x) => x.steps.skill, 'task'],
    ['skill step', (x) => x.steps.skill, 'expect'],
    ['MCP step', (x) => x.steps.mcp, 'tool'],
    ['MCP step', (x) => x.steps.mcp, 'task'],
    ['MCP step', (x) => x.steps.mcp, 'expect'],
    ['MCP server', (x) => x.at.server, 'name'],
    ['instruction', (x) => x.at.instruction, 'title'],
    ['instruction', (x) => x.at.instruction, 'body'],
    ['instruction', (x) => x.at.instruction, 'slug', pattern],
    ['skill', (x) => x.at.skill, 'title'],
    ['skill', (x) => x.at.skill, 'slug'],
    ['skill', (x) => x.at.skill, 'description'],
    ['skill', (x) => x.at.skill, 'body'],
    ['skill', (x) => x.at.skill, 'argumentHint'],
    ['prompt', (x) => x.at.skill, 'argumentHint', command],
    ['workflow', (x) => x.at.flow, 'name'],
    ['workflow', (x) => x.at.flow, 'slug'],
    ['workflow', (x) => x.at.flow, 'description'],
    ['workflow', (x) => x.at.flow, 'argumentHint'],
    ['workflow', (x) => x.at.flow, 'intro'],
  ];
  it.each(cases)('$0: $2', (_, where, field, prepare = same) => {
    const setup = full();
    const project = prepare(setup.project);
    const at = where(setup);
    const edited = setField(project, at, field, 'zebra');
    valid(edited);
    expect(readField(edited, at, field)).toBe('zebra');
    expect(textOf(project)).not.toContain('zebra');
    expect(textOf(edited)).toContain('zebra');
    // Emptying a field never leaves a document that cannot be opened again.
    if (field !== 'slug' && !(at.list === 'mcpServers') && field !== 'tool') {
      valid(setField(edited, at, field, ''));
    }
  });

  it('joins lines in a field that holds one line', () => {
    const { project, at } = full();
    const edited = setField(project, at.agent, 'model', 'A\nB');
    valid(edited);
    expect(readField(edited, at.agent, 'model')).toBe('A B');
    expect(readField(setField(project, at.agent, 'role', 'A\nB'), at.agent, 'role')).toBe('A\nB');
  });

  it('leaves empty optional fields out of the document', () => {
    const { project, at, steps } = full();
    for (const [where, field] of [
      [at.agent, 'model'],
      [at.flow, 'intro'],
      [steps.agent, 'title'],
      [steps.skill, 'task'],
    ] as const) {
      expect(setField(setField(project, where, field, 'x'), where, field, '')).toEqual(project);
    }
  });
});

it('updates every agent that uses a shared instruction', () => {
  const { project, at } = full();
  const edited = setField(project, at.instruction, 'body', 'Prefer small functions.');
  const agents = compile(edited).files.filter((file) => file.path.includes('/agents/'));
  expect(agents).toHaveLength(2);
  for (const { content } of agents) expect(content).toContain('Prefer small functions.');
});

it('keeps every reference when items are renamed', () => {
  const { project, at } = full();
  let edited = setMode(project, 'guided');
  edited = setField(edited, at.agent2, 'name', 'Reviewer');
  edited = setField(edited, at.skill, 'title', 'Release notes');
  edited = setField(edited, at.attachedSkill, 'slug', 'house-style');
  edited = setField(edited, at.server, 'name', 'tracker');
  edited = setField(edited, at.instruction, 'title', 'Coding style');
  valid(edited);
  const text = textOf(edited);
  expect(text).toContain('.github/agents/reviewer.agent.md');
  expect(text).toContain('select the **Reviewer** agent');
  expect(text).toContain('Use the `release-notes` skill.');
  expect(text).toMatch(/skills:\n {2}- house-style/);
  expect(text).toContain('- tracker/*');
  expect(text).toContain('Use the `tracker/{{MCP_TOOL}}` tool.');
  expect(text).toContain('## Coding style');
  expect(text).not.toMatch(/MCP_SERVER|skill-2|Agent 2/);
});

describe('names', () => {
  it('refuses file names that are taken or cannot be used', () => {
    const { project, at } = full();
    expect(fileNameProblem(project, at.agent, 'agent')).toBeNull();
    expect(fileNameProblem(project, at.agent, 'Agent-2')).toMatch(/already/);
    expect(fileNameProblem(project, at.agent, '../x')).toMatch(/file name/);
    expect(fileNameProblem(project, at.agent, '')).toMatch(/needed/);
    expect(fileNameProblem(project, at.skill, 'My skill')).toMatch(/lowercase/);
    expect(fileNameProblem(project, at.skill, 'x'.repeat(65))).toMatch(/64/);
    // A workflow becomes a skill as well.
    expect(fileNameProblem(project, at.skill, 'untitled-project')).toMatch(/already/);
    expect(fileNameProblem(project, at.flow, 'skill')).toMatch(/already/);
  });

  it('refuses server names that are taken or are not one word', () => {
    const { project, at } = full();
    const more = attach(project, at.agent.id, { kind: 'mcp' }, newId);
    expect(more.mcpServers.map((server) => server.name)).toEqual([
      '{{MCP_SERVER}}',
      '{{MCP_SERVER_2}}',
    ]);
    expect(serverNameProblem(more, at.server.id, '{{MCP_SERVER_2}}')).toMatch(/already/);
    expect(serverNameProblem(more, at.server.id, 'a/b')).toMatch(/one word/);
    expect(serverNameProblem(more, at.server.id, 'tracker')).toBeNull();
  });
});

describe('tools', () => {
  it('switches a built-in tool on and off', () => {
    const { project, at } = full();
    const on = setTool(project, at.agent.id, 'edit', true);
    expect(textOf(on)).toContain('- edit');
    expect(setTool(on, at.agent.id, 'edit', true)).toBe(on);
    expect(setTool(on, at.agent.id, 'edit', false)).toEqual(project);
  });

  it('gives an agent some tools of a server, and takes the server away', () => {
    const { project, at } = full();
    const some = setServerTools(project, at.agent.id, at.server.id, ['find_issue']);
    valid(some);
    expect(textOf(some)).toContain('{{MCP_SERVER}}/find_issue');
    expect(first(detach(some, at.agent.id, at.server.id).agents).mcp).toEqual([]);
  });

  it('deletes a server with every use of it', () => {
    const { project, at } = full();
    const edited = deleteItem(project, at.server.id);
    valid(edited);
    expect(edited.mcpServers).toEqual([]);
    expect(first(edited.agents).mcp).toEqual([]);
    expect(mainFlow(edited).nodes.some((node) => node.type === 'mcp')).toBe(false);
  });

  it('lists the placeholder names of a new MCP step in the run guide', () => {
    const guide = compile(full().project).files.find((file) => file.path.includes('GUIDE'));
    expect(guide?.content).toMatch(
      /Placeholders to fill in: .*`\{\{MCP_SERVER\}\}`.*`\{\{MCP_TOOL\}\}`/,
    );
  });
});

describe('instructions', () => {
  it('detaches an instruction that starts to apply to the whole project', () => {
    const { project, at } = full();
    const edited = changeScope(project, at.instruction.id, { type: 'repository' });
    expect(edited.agents.flatMap((agent) => agent.instructionIds)).toEqual([]);
    const files = changeScope(project, at.instruction.id, { type: 'files', applyTo: '' });
    expect(files.agents.flatMap((agent) => agent.instructionIds)).toHaveLength(2);
    expect(compile(files).problems.map((problem) => problem.id)).toContain('V08');
  });

  it('changes the order in the agent file', () => {
    let { project, at } = full();
    project = attach(project, at.agent.id, { kind: 'instruction' }, newId);
    const [a = '', b = ''] = first(project.agents).instructionIds;
    const edited = moveUp(project, at.agent.id, b);
    expect(first(edited.agents).instructionIds).toEqual([b, a]);
    expect(moveUp(edited, at.agent.id, b)).toBe(edited);
  });
});

describe('prompts and skills', () => {
  it('saves a prompt step as a command that the step then uses', () => {
    let { project, steps } = full();
    project = setField(project, steps.prompt, 'title', 'Release note');
    project = setField(project, steps.prompt, 'text', 'Write a note for {{version}}.');
    const saved = savePrompt(project, steps.prompt.id, newId);
    const done = setField(saved.project, { list: 'skills', id: saved.id }, 'description', 'Notes.');
    valid(done);
    const skill = compile(done).files.find((file) => file.path.includes('/release-note/'));
    expect(skill?.content).toContain('disable-model-invocation: true');
    expect(skill?.content).toContain('Write a note for {{version}}.');
    expect(mainFlow(done).nodes.find((node) => node.id === steps.prompt.id)).toMatchObject({
      type: 'skill',
      skillId: saved.id,
    });
  });

  it('refers to a skill that exists at work without writing a file for it', () => {
    let { project, at } = full();
    project = setField(project, at.attachedSkill, 'slug', 'company-style');
    project = setField(project, at.attachedSkill, 'description', '');
    project = setField(project, at.attachedSkill, 'body', '');
    const ids = (p: Project) => compile(p).problems.map((problem) => problem.id);
    expect(ids(project)).toContain('V04');
    const edited = update(project, at.attachedSkill as At<'skills'>, { existing: true });
    valid(edited);
    expect(ids(edited)).not.toContain('V04');
    const { files } = compile(edited);
    expect(files.some((file) => file.path.includes('company-style'))).toBe(false);
    const agent = files.find((file) => file.path.includes('/agents/agent.agent'))?.content;
    expect(agent).toMatch(/skills:\n {2}- company-style/);
    expect(agent).toContain('- `company-style`\n');
    expect(files.find((file) => file.path.includes('GUIDE'))?.content).toContain(
      'already exist at work: `company-style`.',
    );
  });
});

describe('text that is still missing', () => {
  it('writes sentences that work without a task', () => {
    const { project } = full();
    const command = textOf(project);
    expect(command).toContain('Start the **Agent** agent as a subagent. Include');
    expect(command).not.toContain('""');
    const guided = textOf(setMode(project, 'guided'));
    expect(guided).toContain('agent and send: `Continue with the Handover above.`');
    expect(guided).toContain('| 1 | **Agent** | Your request |');
  });

  it('V22 warns about a prompt, instruction or skill without text', () => {
    const { project: ready, at, steps } = full();
    const project = setField(ready, at.instruction, 'body', '');
    const missing = (p: Project) =>
      compile(p)
        .problems.filter((problem) => problem.id === 'V22')
        .map((problem) => problem.itemId);
    expect(missing(project)).toEqual([at.instruction.id, steps.prompt.id]);
    let edited = setField(project, at.instruction, 'body', 'Rules.');
    edited = setField(edited, steps.prompt, 'text', 'Do it.');
    expect(missing(edited)).toEqual([]);
  });
});

it('changes the project settings', () => {
  const { project } = full();
  const edited = setTarget(project, { handoff: 'tool', allowedModels: ['A', 'B'] });
  valid(edited);
  expect(edited.target).toMatchObject({ profile: 'copilot-harness', allowedModels: ['A', 'B'] });
});

it('places an instruction for the whole project and still edits it', () => {
  const placed = placeInstruction(newProject('p'), undefined, { x: 0, y: 0 }, newId);
  const at: At = { list: 'instructions', id: first(placed.project.instructions).id };
  const edited = setField(placed.project, at, 'body', 'Use tabs.');
  expect(textOf(edited)).toContain('Use tabs.');
});
