// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { changed, first, loadFixture } from '../testing/fixtures.ts';
import { parseProject } from './parse.ts';
import type { Project } from './project.ts';

const project = loadFixture('feature-delivery');
const errorsAfter = (change: (draft: Project) => void) => {
  const result = parseProject(changed(project, change));
  return result.ok ? [] : result.errors;
};

describe('parseProject', () => {
  it('reads both fixtures without changing them', () => {
    for (const name of ['feature-delivery', 'triage-bug']) {
      const loaded = loadFixture(name);
      expect(parseProject(structuredClone(loaded))).toEqual({ ok: true, project: loaded });
    }
  });

  it.each([null, 7, [], {}, { schemaVersion: 'x' }])('rejects %j', (input) => {
    expect(parseProject(input).ok).toBe(false);
  });

  it('explains that a newer version cannot be opened', () => {
    const result = parseProject({ ...project, schemaVersion: 2 });
    expect(result).toEqual({
      ok: false,
      errors: ['This project was saved by a newer version of AgentLoom.'],
    });
  });

  it('rejects references to missing items', () => {
    expect(errorsAfter((p) => first(p.agents).instructionIds.push('gone'))).toEqual([
      'agents.0.instructionIds.0: Refers to instruction "gone", which does not exist',
    ]);
    expect(errorsAfter((p) => (first(first(p.flows).edges).to = 'gone'))).toHaveLength(1);
  });

  it('rejects duplicate IDs', () => {
    expect(errorsAfter((p) => p.agents.push(first(p.agents)))).toEqual([
      'agents.3.id: Duplicate ID "planner"',
    ]);
  });

  it.each(['../escape', 'a/b', 'a\\b', '.hidden', 'a:b', 'trailing.', ''])(
    'rejects the unsafe file name %j',
    (slug) => {
      expect(errorsAfter((p) => (first(p.agents).slug = slug))).toHaveLength(1);
    },
  );
});
