// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { exitName, exitsOf } from '../model/graph.ts';
import { parseProject } from '../model/parse.ts';
import type { Project } from '../model/project.ts';
import { changed, first, loadFixture } from '../testing/fixtures.ts';
import { clipFromText, clipToText, extract, paste } from './clip.ts';
import {
  addBranch,
  cardId,
  changeExit,
  connect,
  connectProblem,
  mainFlow,
  positionsOf,
  removeBranch,
} from './flow.ts';
import {
  addStep,
  attach,
  attachProblem,
  deleteItem,
  detach,
  newProject,
  placeInstruction,
  placeInstructionProblem,
  remove,
  rename,
  renameProject,
} from './items.ts';
import { slugify, unique } from './names.ts';

let count = 0;
const newId = () => `n${++count}`;
const valid = (project: Project) => {
  const result = parseProject(structuredClone(project));
  expect(result.ok ? [] : result.errors).toEqual([]);
};

/** The names of the steps in order, following single lines from Start. */
function chain(project: Project) {
  const flow = mainFlow(project);
  const names = ['start'];
  let id: string | undefined = 'start';
  while (id && names.length < 50) {
    id = flow.edges.find((edge) => edge.from === id)?.to;
    const node = flow.nodes.find((item) => item.id === id);
    if (node?.type === 'agent') {
      names.push(project.agents.find((agent) => agent.id === node.agentId)?.name ?? '?');
    } else if (node) names.push(node.type);
  }
  return names;
}

/** Start > Agent > Agent 2 > Agent 3 > End */
function three() {
  let project = newProject('p');
  let after = 'start';
  const steps: string[] = [];
  for (let i = 0; i < 3; i++) {
    const added = addStep(project, { kind: 'agent' }, { after }, newId);
    project = added.project;
    after = added.id;
    steps.push(after);
  }
  const [a = '', b = '', c = ''] = steps;
  const [agentA = '', agentB = '', agentC = ''] = project.agents.map((agent) => agent.id);
  return { project, steps: [a, b, c] as const, agents: [agentA, agentB, agentC] as const };
}

describe('names', () => {
  it.each([
    ['Coding style!', 'coding-style'],
    ['  Résumé_v2 ', 'resume-v2'],
    ['తెలుగు', ''],
    [`${'a'.repeat(59)} b`, 'a'.repeat(59)],
  ])('slugify %j', (text, slug) => expect(slugify(text)).toBe(slug));

  it('counts up from the name without its number', () => {
    expect(unique('Agent', ['agent'], ' ')).toBe('Agent 2');
    expect(unique('Agent 2', ['Agent', 'Agent 2'], ' ')).toBe('Agent 3');
  });
});

describe('adding steps', () => {
  it('starts with a valid project and builds a chain', () => {
    valid(newProject('p'));
    const { project } = three();
    valid(project);
    expect(chain(project)).toEqual(['start', 'Agent', 'Agent 2', 'Agent 3', 'end']);
    expect(project.agents.map((agent) => agent.slug)).toEqual(['agent', 'agent-2', 'agent-3']);
  });

  it('makes room to the right, so steps never overlap', () => {
    const { project } = three();
    const places = positionsOf(project);
    const xs = mainFlow(project).nodes.map((node) => places[node.id]?.x ?? 0);
    xs.sort((a, b) => a - b);
    expect(xs.slice(1).every((x, i) => x - (xs[i] ?? 0) >= 160)).toBe(true);
  });

  it('inserts into a line and keeps what the line said', () => {
    const triage = loadFixture('triage-bug');
    const { project, id } = addStep(triage, { kind: 'prompt' }, { edgeId: 'e3' }, newId);
    valid(project);
    const { edges } = mainFlow(project);
    expect(edges.find((edge) => edge.id === 'e3')).toMatchObject({ to: id, label: 'Yes' });
    expect(edges.find((edge) => edge.from === id)).toMatchObject({ to: 'next', kind: 'next' });
  });

  it('uses an existing agent without copying it', () => {
    const { project, agents } = three();
    const again = addStep(project, { kind: 'agent', id: agents[0] }, { at: { x: 0, y: 9 } }, newId);
    expect(again.project.agents).toHaveLength(3);
    expect(again.project.view.positions[again.id]).toEqual({ x: 0, y: 9 });
    expect(mainFlow(again.project).edges).toHaveLength(4);
  });
});

describe('connecting', () => {
  const { project, steps } = three();
  const [a, b, c] = steps;
  it.each([
    [a, a, 'itself'],
    [a, 'start', 'before Start'],
    ['end', a, 'last step'],
    [a, b, 'already connected'],
    [c, a, 'round forever'],
  ])('refuses %s to %s', (from, to, reason) => {
    expect(connectProblem(project, from, to)).toContain(reason);
    expect(connect(project, from, to, newId)).toBe(project);
  });
  it('replaces the old next step', () => {
    const next = connect(project, a, c, newId);
    expect(chain(next)).toEqual(['start', 'Agent', 'Agent 3', 'end']);
    valid(next);
  });
  it('does not count a limited retry as a loop', () => {
    const feature = loadFixture('feature-delivery');
    expect(connectProblem(feature, 'plan', 'implement')).toBeNull();
  });
});

describe('branches', () => {
  /** Where every way out of a step leads. */
  const ways = (project: Project, id: string) =>
    exitsOf(mainFlow(project), id).map(
      (edge) =>
        `${exitName(edge)}>${edge.to ?? '?'}${edge.maxAttempts ? ` x${edge.maxAttempts}` : ''}`,
    );
  const place = (kind: 'decision' | 'ask' | 'gate') => {
    const { project, steps } = three();
    const added = addStep(project, { kind }, { after: steps[1] }, newId);
    valid(added.project);
    return { ...added, steps };
  };

  it('puts a decision on a line, with one branch still to connect', () => {
    const { project, id, steps } = place('decision');
    expect(ways(project, steps[1])).toEqual([`>${id}`]);
    expect(ways(project, id)).toEqual([`Yes>${steps[2]}`, 'Otherwise>?']);
    // The next step added after it takes the free branch.
    const more = addStep(project, { kind: 'prompt' }, { after: id }, newId);
    valid(more.project);
    expect(ways(more.project, id)).toEqual([`Yes>${steps[2]}`, `Otherwise>${more.id}`]);
  });
  it('a question can stop, and a gate sends work back', () => {
    const ask = place('ask');
    expect(ways(ask.project, ask.id)).toEqual([`Continue>${ask.steps[2]}`, 'Stop>end']);
    const gate = place('gate');
    expect(ways(gate.project, gate.id)).toEqual([
      `Approved>${gate.steps[2]}`,
      `Rejected>${gate.steps[1]} x3`,
    ]);
  });
  it('limits a branch that goes back, and keeps a limit that was chosen', () => {
    const { project, id, steps } = place('decision');
    const [, otherwise] = exitsOf(mainFlow(project), id);
    const exit = otherwise?.id ?? '';
    let draft = connect(project, id, steps[0], newId, exit);
    expect(ways(draft, id)[1]).toBe(`Otherwise>${steps[0]} x3`);
    draft = connect(changeExit(draft, exit, { maxAttempts: 5 }), id, steps[1], newId, exit);
    expect(ways(draft, id)[1]).toBe(`Otherwise>${steps[1]} x5`);
    draft = connect(draft, id, 'end', newId, exit);
    expect(ways(draft, id)[1]).toBe('Otherwise>end');
    valid(draft);
  });
  it('limits the branch when a later step closes the loop', () => {
    const { project, id, steps } = place('decision');
    const fix = addStep(project, { kind: 'prompt' }, { after: id }, newId);
    const draft = connect(fix.project, fix.id, steps[1], newId);
    expect(ways(draft, id)).toEqual([`Yes>${steps[2]}`, `Otherwise>${fix.id} x3`]);
    expect(ways(draft, fix.id)).toEqual([`>${steps[1]}`]);
  });
  it('asks which branch to change when all of them are used', () => {
    const triage = loadFixture('triage-bug');
    expect(connectProblem(triage, 'cause', 'end')).toContain('which branch');
    expect(connectProblem(triage, 'cause', 'end', 'e4')).toBeNull();
    expect(connectProblem(triage, 'cause', 'questions', 'e4')).toContain('already');
  });
  it('adds and removes branches within the limits', () => {
    const { project, id } = place('decision');
    let draft = project;
    for (let i = 0; i < 12; i++) draft = addBranch(draft, id, newId);
    const names = ways(draft, id).map((way) => way.split('>')[0]);
    expect(names).toHaveLength(10);
    expect(names.at(-1)).toBe('Otherwise');
    expect(new Set(names).size).toBe(10);
    for (const edge of exitsOf(mainFlow(draft), id)) draft = removeBranch(draft, edge.id);
    expect(ways(draft, id)).toHaveLength(2);
    valid(draft);
  });
  it('has one "otherwise" at most, and reads it last', () => {
    const { project, id } = place('decision');
    const [yes] = exitsOf(mainFlow(project), id);
    const draft = changeExit(project, yes?.id ?? '', { otherwise: true, label: 'Else\nwise' });
    const exits = exitsOf(mainFlow(draft), id);
    expect(exits.map((edge) => [edge.label, !!edge.otherwise])).toEqual([
      ['Otherwise', false],
      ['Else wise', true],
    ]);
    valid(draft);
  });
  it('keeps a branch and its text when the step behind it is removed', () => {
    const triage = remove(loadFixture('triage-bug'), [], ['e4']);
    expect(ways(triage, 'cause')).toEqual(['Yes>next', 'Otherwise>?']);
    const { project, id } = place('decision');
    const fix = addStep(project, { kind: 'prompt' }, { after: id }, newId);
    const open = remove(fix.project, [fix.id]);
    expect(ways(open, id)[1]).toBe('Otherwise>?');
    valid(open);
  });
  it('restores the line when a decision, question or gate is removed', () => {
    for (const kind of ['decision', 'ask', 'gate'] as const) {
      const { project, id, steps } = place(kind);
      const draft = remove(project, [id]);
      valid(draft);
      expect(ways(draft, steps[1])).toEqual([`>${steps[2]}`]);
    }
  });
  it('copies branches with their text', () => {
    const triage = loadFixture('triage-bug');
    const clip = extract(triage, ['cause', 'questions']);
    if (!clip) throw new Error('Nothing copied');
    valid(clip);
    const { project, ids } = paste(triage, clip, { x: 0, y: 500 }, newId);
    valid(project);
    expect(ways(project, ids[0] ?? '')).toEqual(['Yes>?', `Otherwise>${ids[1]}`]);
  });
});

describe('attaching', () => {
  it('shares one instruction between two agents', () => {
    const { project, agents } = three();
    const one = attach(project, agents[0], { kind: 'instruction' }, newId);
    const id = first(one.instructions).id;
    const two = attach(one, agents[1], { kind: 'instruction', id }, newId);
    expect(two.instructions).toHaveLength(1);
    expect(two.agents.map((agent) => agent.instructionIds)).toEqual([[id], [id], []]);
    expect(attachProblem(two, agents[1], { kind: 'instruction', id })).toContain('already has');
    expect(first(detach(two, agents[0], id).agents).instructionIds).toEqual([]);
    valid(two);
  });

  it('keeps shared items when an agent is deleted', () => {
    const { project, steps, agents } = three();
    let draft = attach(project, agents[0], { kind: 'instruction' }, newId);
    draft = attach(draft, agents[0], { kind: 'skill' }, newId);
    draft = remove(draft, [steps[0]]);
    expect(draft.agents.map((agent) => agent.name)).toEqual(['Agent 2', 'Agent 3']);
    expect([draft.instructions.length, draft.skills.length]).toEqual([1, 1]);
    valid(draft);
  });

  it('moves a project-wide instruction into the agent instead of repeating it', () => {
    const { project, agents } = three();
    const placed = placeInstruction(project, undefined, { x: 5, y: 5 }, newId);
    const id = first(placed.project.instructions).id;
    expect(placed.id).toBe(cardId(id));
    expect(positionsOf(placed.project)[placed.id]).toEqual({ x: 5, y: 5 });
    const next = attach(placed.project, agents[0], { kind: 'instruction', id }, newId);
    expect(first(next.instructions).scope.type).toBe('attached');
    expect(positionsOf(next)[placed.id]).toBeUndefined();
    expect(placeInstructionProblem(next, id)).toContain('is attached to Agent');
  });

  it('keeps a file pattern when the instruction is also attached', () => {
    const feature = loadFixture('feature-delivery');
    const next = attach(feature, 'planner', { kind: 'instruction', id: 'typescript-tests' }, newId);
    expect(next.instructions).toEqual(feature.instructions);
  });
});

describe('removing', () => {
  it('joins the steps on both sides', () => {
    const { project, steps } = three();
    expect(chain(remove(project, [steps[1]]))).toEqual(['start', 'Agent', 'Agent 3', 'end']);
    expect(chain(remove(project, [...steps]))).toEqual(['start', 'end']);
    expect(Object.keys(remove(project, [...steps]).view.positions)).toEqual(['start', 'end']);
  });
  it('never removes Start or End', () => {
    const { project } = three();
    expect(mainFlow(remove(project, ['start', 'end'])).nodes).toHaveLength(5);
  });
  it('removes only a line when only a line is chosen', () => {
    const { project } = three();
    const line = first(mainFlow(project).edges);
    const next = remove(project, [], [line.id]);
    expect(mainFlow(next).nodes).toHaveLength(5);
    expect(mainFlow(next).edges).toHaveLength(3);
  });
  it('drops a retry that would lead back to its own gate', () => {
    const feature = remove(loadFixture('feature-delivery'), ['plan']);
    valid(feature);
    expect(mainFlow(feature).edges.some((edge) => edge.from === edge.to)).toBe(false);
  });
  it('deletes an item everywhere it is used', () => {
    const feature = deleteItem(loadFixture('feature-delivery'), 'coding-standards');
    expect(feature.agents.flatMap((agent) => agent.instructionIds)).toEqual([]);
    valid(feature);
  });
});

describe('renaming', () => {
  it('updates an automatic file name, but not a chosen one', () => {
    const { project, agents } = three();
    const named = rename(project, agents[0], 'Code Reviewer');
    expect(first(named.agents)).toMatchObject({ name: 'Code Reviewer', slug: 'code-reviewer' });
    const custom = changed(named, (p) => (first(p.agents).slug = 'mine'));
    expect(first(rename(custom, agents[0], 'Other').agents).slug).toBe('mine');
  });
  it('falls back when the name has no letters for a file name', () => {
    const { project, agents } = three();
    const named = rename(project, agents[2], 'తెలుగు');
    expect(named.agents[2]).toMatchObject({ name: 'తెలుగు', slug: 'agent-3' });
    valid(named);
  });
  it('ignores an empty name and removes line breaks', () => {
    const { project, agents } = three();
    expect(rename(project, agents[0], '  ')).toBe(project);
    expect(first(rename(project, agents[0], 'a\nb').agents).name).toBe('a b');
  });
  it('renames the workflow with the project until it has its own name', () => {
    const named = renameProject(newProject('p'), 'Ship it');
    expect(mainFlow(named)).toMatchObject({ name: 'Ship it', slug: 'ship-it' });
    const own = changed(named, (p) => (first(p.flows).name = 'Release'));
    expect(mainFlow(renameProject(own, 'Other')).name).toBe('Release');
  });
});

describe('copy and paste', () => {
  it('copies agents, shares their instructions and keeps the lines between them', () => {
    const { project, steps, agents } = three();
    const draft = attach(project, agents[0], { kind: 'instruction' }, newId);
    const clip = extract(draft, ['start', steps[0], steps[1]]);
    if (!clip) throw new Error('Nothing copied');
    valid(clip);
    const { project: next, ids } = paste(draft, clip, { x: 0, y: 200 }, newId);
    valid(next);
    expect(ids).toHaveLength(2);
    expect(next.agents.map((agent) => agent.name).slice(3)).toEqual(['Agent 4', 'Agent 5']);
    expect(next.instructions).toHaveLength(1);
    expect(next.agents[3]?.instructionIds).toEqual([first(next.instructions).id]);
    expect(mainFlow(next).edges).toHaveLength(5);
  });

  it('brings everything along into another project', () => {
    const clip = extract(loadFixture('feature-delivery'), ['implement', 'review']);
    const text = clip ? clipToText(clip) : '';
    const read = clipFromText(text);
    if (!read) throw new Error('Not readable');
    const { project } = paste(newProject('other'), read, { x: 0, y: 0 }, newId);
    valid(project);
    expect(project.agents.map((agent) => agent.slug)).toEqual(['implementer', 'reviewer']);
    expect(project.instructions.map((item) => item.title)).toEqual(['Coding standards']);
    const again = paste(project, read, { x: 0, y: 0 }, newId);
    valid(again.project);
  });

  it.each(['', 'hello', '{}', '{"agentloom-clip":{"schemaVersion":1}}', 'null'])(
    'ignores the text %j',
    (text) => expect(clipFromText(text)).toBeNull(),
  );
  it('copies nothing when only Start and End are chosen', () => {
    expect(extract(newProject('p'), ['start', 'end'])).toBeNull();
  });
});
