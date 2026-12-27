import { describe, expect, it } from 'vitest';
import { planWorkflow } from '../compile/plan.ts';
import type { Project } from '../model/project.ts';
import { templates } from '../templates/templates.ts';
import { changed, first, intoSubflow, loadFixture } from '../testing/fixtures.ts';
import { hideSecrets } from '../validate/secrets.ts';
import { wrap } from './diagram.ts';
import { abilityTexts, renderOverview } from './overview.ts';

const feature = loadFixture('feature-delivery');
const triage = loadFixture('triage-bug');
const all: [string, Project][] = [
  ['feature-delivery', feature],
  ['triage-bug', triage],
  ['a sub-flow', intoSubflow(feature, ['implement', 'review'])],
  ...templates.map(({ name, project }): [string, Project] => [name, project]),
];

function read(project: Project, texts = true) {
  const page = renderOverview(project, { texts });
  if (!page) throw new Error('Nothing to show');
  const xml = `<div xmlns="http://www.w3.org/1999/xhtml">${page.body}</div>`;
  const document = new DOMParser().parseFromString(xml, 'application/xhtml+xml');
  expect(document.querySelector('parsererror')?.textContent).toBeUndefined();
  return { ...page, document, text: document.documentElement.textContent ?? '' };
}

describe.each(all)('%s', (_, project) => {
  it('gives a page that loads nothing and names every step', () => {
    const { document, body, text } = read(project);
    expect(document.querySelectorAll('script, link, img, iframe, a, style')).toHaveLength(0);
    expect(body.replaceAll('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:/);
    const plan = planWorkflow(project);
    if (plan.type === 'none') throw new Error('No workflow');
    expect(document.querySelectorAll('ol.steps > li')).toHaveLength(plan.steps.length);
    for (const { title } of plan.steps) expect(text).toContain(title);
    expect(body).not.toMatch(/undefined|NaN|\[object/);
    const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('is the same every time', () => {
    expect(renderOverview(project, { texts: true })).toEqual(
      renderOverview(project, { texts: true }),
    );
  });

  it('leaves out every long text when asked', () => {
    const { text, document } = read(project, false);
    expect(document.querySelectorAll('details')).toHaveLength(0);
    for (const { role, boundaries } of project.agents) {
      expect(text).not.toContain(role.trim());
      if (boundaries) expect(text).not.toContain(boundaries.trim());
    }
    for (const { body } of [...project.instructions, ...project.skills]) {
      if (body.trim()) expect(text).not.toContain(body.trim());
    }
  });
});

describe('the page', () => {
  it('shows names and texts as text only', () => {
    const attack = '</text></svg><img src=x onerror="alert(1)"><script>alert(1)</script>';
    const project = changed(triage, (p) => {
      p.name = attack;
      const flow = first(p.flows);
      flow.name = attack;
      flow.description = attack;
      for (const agent of p.agents) Object.assign(agent, { name: attack, role: `${attack}\u0001` });
      for (const edge of flow.edges) if (edge.kind === 'branch') edge.label = attack;
      for (const node of flow.nodes) if ('question' in node) node.question = attack;
    });
    const { document } = read(project);
    expect(document.querySelectorAll('script, img')).toHaveLength(0);
  });

  it('hides secrets wherever they are, and says how many', () => {
    const token = `ghp_${'a1B2'.repeat(9)}`;
    const project = changed(feature, (p) => {
      const agent = first(p.agents);
      agent.role = `Use ${token} to sign in.`;
      agent.description = `password: hunter2hunter2`;
      first(p.flows).name = `Flow ${token}`;
      for (const node of first(p.flows).nodes) if (node.type === 'gate') node.title = token;
    });
    const { body, hidden, title } = read(project);
    expect(body + title).not.toContain(token);
    expect(body).not.toContain('hunter2');
    expect(body).toContain('Use [hidden] to sign in.');
    expect(hidden).toBe(4);
  });

  it('never shows the settings of a server', () => {
    const project = changed(feature, (p) => {
      p.mcpServers.push({
        id: 'jira',
        name: 'jira',
        connection: { type: 'http', url: 'https://jira.internal.example' },
      });
      first(p.agents).mcp = [{ serverId: 'jira', tools: '*' }];
    });
    const { text } = read(project);
    expect(text).not.toContain('internal.example');
    expect(text).toContain('Yes: jira');
  });

  it('says in words what agents can do', () => {
    const { text } = read(feature);
    expect(text).toContain(
      'Only Implementer can change files, run commands and reach outside the project.',
    );
    expect(text).toContain('It asks for approval once: Approve plan.');
    const base = { name: 'A', read: 'yes', change: 'no', run: 'no', outside: 'no' } as const;
    expect(abilityTexts([base])).toEqual([
      'No agent can change files, run commands or reach outside the project.',
    ]);
    expect(abilityTexts([{ ...base, change: 'unknown' }])[0]).toBe(
      'A may be able to change files, depending on the tools.',
    );
  });

  it('works without a workflow, and not at all without items', () => {
    const agents = changed(feature, (p) => {
      p.flows = [];
    });
    expect(read(agents).text).toContain('Who can do what');
    const empty = changed(agents, (p) => {
      p.agents = [];
      p.instructions = [];
      p.skills = [];
    });
    expect(renderOverview(empty, { texts: true })).toBeNull();
  });
});

it('hides a whole private key', () => {
  const key = '-----BEGIN RSA PRIVATE KEY-----\nabc123\n-----END RSA PRIVATE KEY-----';
  expect(hideSecrets(`Before\n${key}\nafter`)).toBe('Before\n[hidden]\nafter');
  expect(hideSecrets('-----BEGIN PRIVATE KEY-----\nabc123')).toBe('[hidden]');
  expect(hideSecrets('api_key = ${API_KEY}')).toBe('api_key = ${API_KEY}');
});

it('breaks text into lines that fit', () => {
  expect(wrap('Plan the work', 1000, 15, 2)).toEqual(['Plan the work']);
  const long = wrap('A very long title that needs far more than two lines of space', 150, 15, 2);
  expect(long).toHaveLength(2);
  expect(long[1]).toMatch(/…$/);
  expect(wrap('x'.repeat(100), 150, 15, 3)).toHaveLength(3);
});
