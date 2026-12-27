import { afterEach, describe, expect, it } from 'vitest';
import { widthOf } from '@/core/edit/flow';
import { changeGroup, group } from '@/core/edit/groups';
import type { Project } from '@/core/model/project';
import { first, intoSubflow, loadFixture } from '@/core/testing/fixtures';
import { showFlow, shownProject, useProject } from '@/state/project';
import { tidy } from './layout';

const feature = loadFixture('feature-delivery');
const made = group(feature, ['approve', 'implement'], () => 'g').project;

type Box = { left: number; right: number; top: number; bottom: number };
async function boxes(project: Project) {
  const places = await tidy(project, new Map());
  return Object.fromEntries(
    first(project.flows).nodes.map((node): [string, Box] => {
      const { x, y } = places[node.id] ?? { x: Number.NaN, y: Number.NaN };
      return [node.id, { left: x, right: x + widthOf(node.type), top: y - 50, bottom: y + 50 }];
    }),
  );
}
const apart = (a: Box, b: Box) =>
  a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

afterEach(() => showFlow(null));

describe('tidy', () => {
  it.each([
    ['without groups', feature],
    ['with a group', made],
    ['with a collapsed group', changeGroup(made, 'g', { collapsed: true })],
  ])('never puts steps on top of each other %s', async (_, project) => {
    const all = Object.values(await boxes(project));
    all.forEach((box, i) => {
      for (const other of all.slice(i + 1)) expect(apart(box, other)).toBe(true);
    });
  });

  it('keeps other steps out of the area of a group', async () => {
    const all = await boxes(made);
    const inside = ['approve', 'implement'].map((id) => all[id]).filter((box) => !!box);
    const area = {
      left: Math.min(...inside.map((box) => box.left)) - 24,
      right: Math.max(...inside.map((box) => box.right)) + 24,
      top: Math.min(...inside.map((box) => box.top)) - 24,
      bottom: Math.max(...inside.map((box) => box.bottom)) + 24,
    };
    for (const id of ['start', 'plan', 'review', 'end']) {
      const box = all[id];
      expect(box && apart(area, box)).toBe(true);
    }
  });

  it('moves only the steps of the sub-flow that is open', async () => {
    useProject.setState({ project: intoSubflow(loadFixture('triage-bug'), ['investigate']) });
    showFlow('part');
    expect(Object.keys(await tidy(shownProject(), new Map())).sort()).toEqual([
      'investigate',
      'part-end',
      'part-start',
    ]);
  });
});
