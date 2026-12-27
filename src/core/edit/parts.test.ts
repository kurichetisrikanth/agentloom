// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseProject } from '../model/parse.ts';
import type { Project } from '../model/project.ts';
import { first, intoSubflow, loadFixture, straighten } from '../testing/fixtures.ts';
import { clipFromText, clipToText, extract, paste } from './clip.ts';
import { flowFirst, inFlow, mainFlow, positionsOf } from './flow.ts';
import { changeGroup, group, groupPlace, membersOf, move, shownAs, ungroup } from './groups.ts';
import { addStep, deleteItem, newProject, remove } from './items.ts';

let count = 0;
const newId = () => `p${++count}`;
const valid = (project: Project) => {
  const result = parseProject(structuredClone(project));
  expect(result.ok ? [] : result.errors).toEqual([]);
};
const line = straighten(loadFixture('feature-delivery'), ['plan', 'implement', 'review']);
const parts = intoSubflow(line, ['implement']);

describe('sub-flows', () => {
  it('are created with their own Start and End, and used as one step', () => {
    const { project, id } = addStep(
      newProject('p'),
      { kind: 'subflow' },
      { edgeId: 'first' },
      newId,
    );
    valid(project);
    expect(project.flows.map((flow) => flow.name)).toEqual(['Untitled project', 'Sub-flow']);
    expect(mainFlow(project).edges.map(({ from, to }) => [from, to])).toEqual([
      ['start', id],
      [id, 'end'],
    ]);
    const again = addStep(project, { kind: 'subflow', id: project.flows[1]?.id ?? '' }, {}, newId);
    expect(again.project.flows).toHaveLength(2);
  });

  it('can be edited without changing the order of the workflows', () => {
    const next = inFlow(parts, 'part', (p) => addStep(p, { kind: 'agent' }, {}, newId).project);
    valid(next);
    expect(next.flows.map((flow) => flow.id)).toEqual(parts.flows.map((flow) => flow.id));
    expect(next.flows[0]).toBe(parts.flows[0]);
    expect(next.flows[1]?.nodes).toHaveLength(4);
  });

  it('stay in the library when their step is removed', () => {
    const next = remove(parts, ['use']);
    expect(next.flows).toHaveLength(2);
    expect(next.agents).toEqual(parts.agents);
  });

  it('are deleted with every use, and with the agents only they had', () => {
    const next = deleteItem(parts, 'part');
    valid(next);
    expect(next.flows).toHaveLength(1);
    expect(mainFlow(next).nodes.some((node) => node.id === 'use')).toBe(false);
    expect(next.agents).toHaveLength(parts.agents.length - 1);
  });

  it('lose the steps of an item that is deleted', () => {
    const node = parts.flows[1]?.nodes.find((item) => item.type === 'agent');
    const next = deleteItem(parts, node?.type === 'agent' ? node.agentId : '');
    valid(next);
    expect(next.flows[1]?.nodes.map(({ type }) => type)).toEqual(['start', 'end']);
  });

  it('are shared by a copy in the same project, and come along to another one', () => {
    const clip = clipFromText(clipToText(extract(parts, ['use']) ?? parts));
    if (!clip) throw new Error('No clip');
    const same = paste(parts, clip, { x: 0, y: 100 }, newId);
    valid(same.project);
    expect(same.project.flows).toHaveLength(2);
    expect(same.project.agents).toEqual(parts.agents);

    const other = paste(newProject('other'), clip, { x: 0, y: 100 }, newId);
    valid(other.project);
    expect(other.project.flows.map((flow) => flow.name)).toEqual(['Untitled project', 'Part']);
    expect(other.project.agents).toHaveLength(1);
    expect(other.ids).toHaveLength(1);
    const again = paste(other.project, clip, { x: 0, y: 200 }, newId);
    valid(again.project);
  });
});

describe('groups', () => {
  const made = group(line, ['start', 'plan', 'implement'], newId);
  const groupId = first(mainFlow(made.project).groups).id;
  const members = (project: Project, id = groupId) =>
    membersOf(mainFlow(project), id).map((node) => node.id);

  it('hold steps, but never Start or End', () => {
    valid(made.project);
    expect(members(made.project)).toEqual(['plan', 'implement']);
    expect(group(line, ['start'], newId).project).toBe(line);
  });

  it('take in more steps, and disappear when the last step leaves', () => {
    const more = group(made.project, [made.id, 'review'], newId);
    expect(members(more.project)).toEqual(['plan', 'implement', 'review']);
    expect(more.id).toBe(made.id);
    const moved = group(made.project, ['plan', 'implement'], newId);
    expect(mainFlow(moved.project).groups).toHaveLength(1);
    expect(mainFlow(remove(made.project, ['plan', 'implement'])).groups).toEqual([]);
  });

  it('keep their steps when they are removed', () => {
    for (const next of [ungroup(made.project, [groupId]), remove(made.project, [made.id])]) {
      expect(mainFlow(next)).toEqual(mainFlow(line));
    }
  });

  it('stand for their steps while collapsed', () => {
    const next = changeGroup(made.project, groupId, { collapsed: true });
    valid(next);
    expect(shownAs(mainFlow(next), 'plan')).toBe(made.id);
    expect(shownAs(mainFlow(next), 'review')).toBe('review');
    expect(changeGroup(next, groupId, { title: ' ' })).toBe(next);
  });

  it('take their steps along when moved', () => {
    const before = positionsOf(made.project);
    const { x, y } = groupPlace(made.project, groupId);
    const next = positionsOf(move(made.project, { [made.id]: { x: x + 10, y: y - 20 } }));
    for (const id of ['plan', 'implement']) {
      expect(next[id]).toEqual({ x: (before[id]?.x ?? 0) + 10, y: (before[id]?.y ?? 0) - 20 });
    }
    expect(next.review).toEqual(before.review);
  });

  it('include a step that is inserted between two of their steps', () => {
    const between = mainFlow(made.project).edges.find((edge) => edge.to === 'implement');
    const inside = addStep(made.project, { kind: 'prompt' }, { edgeId: between?.id ?? '' }, newId);
    expect(members(inside.project)).toContain(inside.id);
    const outside = addStep(made.project, { kind: 'prompt' }, { after: 'implement' }, newId);
    expect(members(outside.project)).not.toContain(outside.id);
  });

  it('are copied with their steps', () => {
    const clip = extract(made.project, [made.id]);
    if (!clip) throw new Error('No clip');
    const next = paste(made.project, clip, { x: 0, y: 100 }, newId);
    valid(next.project);
    expect(mainFlow(next.project).groups).toHaveLength(2);
    expect(next.ids).toEqual([expect.stringMatching(/^group:/)]);
  });

  it('belong to one workflow', () => {
    const next = inFlow(parts, 'part', (p) => group(p, ['implement'], newId).project);
    expect(mainFlow(next).groups).toEqual([]);
    expect(mainFlow(flowFirst(next, 'part')).groups).toHaveLength(1);
  });
});
