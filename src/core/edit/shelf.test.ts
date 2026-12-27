// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compile } from '../compile/compile.ts';
import { parseProject } from '../model/parse.ts';
import { changed, first, intoSubflow, loadFixture } from '../testing/fixtures.ts';
import { newProject } from './items.ts';
import { pack, unpack } from './shelf.ts';

const feature = loadFixture('feature-delivery');
const ids = () => {
  let n = 0;
  return () => `id-${n++}`;
};
const put = (project = newProject('p'), id = 'implementer', from = feature, newId = ids()) => {
  const result = unpack(project, pack(from, id), id, newId);
  if (!result) throw new Error('Not readable');
  expect(parseProject(result.project).ok).toBe(true);
  return result;
};

describe('personal library', () => {
  it('takes an agent with everything it needs, and nothing else', () => {
    const packed = pack(feature, 'implementer');
    expect(parseProject(packed).ok).toBe(true);
    expect(packed.agents.map(({ id }) => id)).toEqual(['implementer']);
    expect(packed.instructions.map(({ id }) => id)).toEqual(['coding-standards']);
    expect(packed.skills).toEqual([]);
  });

  it('adds it to another project, where it writes the same file', () => {
    const { project, id } = put();
    const agent = project.agents.find((item) => item.id === id);
    expect(agent?.name).toBe('Implementer');
    expect(first(project.flows).nodes).toHaveLength(2);
    const file = compile(project).preview.find(({ path }) => path.includes('implementer'));
    expect(file?.content).toContain('## Coding standards');
  });

  it('uses what is already there', () => {
    const newId = ids();
    const once = put(undefined, undefined, undefined, newId);
    const twice = put(once.project, undefined, undefined, newId);
    expect(twice).toEqual(once);
    const both = put(once.project, 'reviewer', feature, newId);
    expect(both.project.instructions).toHaveLength(1);
  });

  it('never replaces an item that was changed in the project', () => {
    const newId = ids();
    const { project } = put(undefined, undefined, undefined, newId);
    const own = changed(project, (p) => (first(p.agents).role = 'Mine'));
    const next = put(own, undefined, undefined, newId);
    expect(next.project.agents.map(({ name, role }) => [name, role === 'Mine'])).toEqual([
      ['Implementer', true],
      ['Implementer 2', false],
    ]);
  });

  it('keeps the steps of a sub-flow', () => {
    const { project, id } = put(undefined, 'part', intoSubflow(feature, ['implement', 'review']));
    const flow = project.flows.find((item) => item.id === id);
    expect(flow?.nodes.map(({ type }) => type).sort()).toEqual(['agent', 'agent', 'end', 'start']);
    expect(project.agents).toHaveLength(2);
  });

  it('refuses something it cannot read', () => {
    expect(unpack(newProject('p'), { broken: true }, 'x', ids())).toBeNull();
  });
});
