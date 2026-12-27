// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { explainFor } from '../compile/compile.ts';
import { planWorkflow, type StepsPlan } from '../compile/plan.ts';
import type { Project } from '../model/project.ts';
import { templates } from '../templates/templates.ts';
import { changed, first, intoSubflow, loadFixture, straighten } from '../testing/fixtures.ts';
import { choicesIn, follow, routeTo, traceOf, type Ways, wayId } from './walk.ts';

const feature = loadFixture('feature-delivery');
const triage = loadFixture('triage-bug');
const inMode = (project: Project, mode: 'command' | 'guided' | 'coordinated') =>
  changed(project, (p) => {
    first(p.flows).mode = mode;
  });
const planOf = (project: Project): StepsPlan => {
  const plan = planWorkflow(project);
  if (plan.type === 'none') throw new Error('No workflow');
  return plan;
};
const stopAt = (project: Project, ways: Ways) => {
  const plan = planOf(project);
  const { place } = follow(plan, ways);
  if (place.type !== 'step') throw new Error(`Not at a step: ${place.type}`);
  return { title: place.stand.step.title, ...explainFor(project).stop(project, plan, place.stand) };
};

const partly = intoSubflow(feature, ['implement', 'review']);
const all: [string, Project][] = [
  ['feature-delivery', feature],
  ['triage-bug', triage],
  ['a sub-flow', partly],
  ['a sub-flow as one command', inMode(partly, 'command')],
  ...templates.map(({ name, project }): [string, Project] => [name, project]),
];

describe.each(all)('%s', (_, project) => {
  const plan = planOf(project);

  it('can reach every branch', () => {
    for (const choice of choicesIn(plan)) {
      const walk = follow(plan, routeTo(plan, choice));
      expect(walk.taken.at(-1)).toMatchObject({ index: choice.index });
      expect(walk.taken.at(-1)?.from).toBe(choice.step);
    }
  });

  it('visits every step once all branches were taken', () => {
    const seen = new Set<string>();
    const steps = new Set<unknown>();
    const walks = [[], ...choicesIn(plan).map((choice) => routeTo(plan, choice))];
    for (let ways of walks) {
      // Goes on as long as there is only one way.
      for (;;) {
        const { place, taken } = follow(plan, ways);
        for (const { from, index } of taken) {
          seen.add(wayId(from, index));
          steps.add(from);
        }
        if (place.type !== 'step') break;
        steps.add(place.stand.step);
        if (place.stand.step.exits.length !== 1) break;
        ways = [...ways, 0];
      }
    }
    expect(plan.steps.filter((step) => !steps.has(step))).toEqual([]);
    const used = [plan.flow, ...project.flows.filter((f) => plan.steps.some((s) => s.part === f))];
    const trace = traceOf(project, plan, seen);
    expect(used.flatMap((f) => f.edges).filter(({ id }) => !trace.lines.has(id))).toEqual([]);
    expect(used.flatMap((f) => f.nodes).filter(({ id }) => !trace.nodes.has(id))).toEqual([]);
  });

  it('can explain every step', () => {
    for (const choice of choicesIn(plan)) {
      const { place } = follow(plan, routeTo(plan, choice));
      if (place.type !== 'step') continue;
      const stop = explainFor(project).stop(project, plan, place.stand);
      expect(stop.active).not.toBe('');
      expect(JSON.stringify(stop)).not.toContain('**');
    }
  });
});

describe('a walk', () => {
  it('stops at a gate, and comes back after a rejection', () => {
    expect(stopAt(feature, [])).toMatchObject({
      title: 'Planner',
      active: 'Planner',
      tools: ['read', 'search'],
      select: 'Planner',
      note: 'Send: Your feature request',
    });
    const gate = stopAt(feature, [0]);
    expect(gate).toMatchObject({ title: 'Approve plan', active: 'Planner' });
    expect(gate.checklist).toHaveLength(3);
    const back = stopAt(feature, [0, 1]);
    expect(back).toMatchObject({ note: 'Stay with Planner and say what to change.' });
    expect(back).not.toHaveProperty('send');
    expect(stopAt(feature, [0, 0])).toMatchObject({
      select: 'Implementer',
      send: 'Implement the approved plan above.',
    });
  });

  it('allows a way back only as often as its limit', () => {
    const plan = planOf(feature);
    const rejections = (n: number) => Array.from({ length: n }, () => [0, 1]).flat();
    expect(follow(plan, rejections(3)).place.type).toBe('step');
    expect(follow(plan, rejections(4)).place).toMatchObject({ type: 'limit', exit: { limit: 3 } });
  });

  it('ends with what the last agent says', () => {
    const plan = planOf(feature);
    const walk = follow(plan, [0, 0, 0, 0]);
    expect(walk.place).toEqual({ type: 'end' });
    expect(explainFor(feature).end(plan, walk.agent)).toBe(
      'The workflow is complete. If changes are needed, select the Implementer agent and send the problems to fix.',
    );
  });

  it('says who works when the user does not choose the agents', () => {
    const command = inMode(straighten(feature, ['plan', 'review']), 'command');
    expect(explainFor(command).start(planOf(command))).toMatchObject({
      send: '/feature-delivery ',
    });
    expect(stopAt(command, [])).toMatchObject({ active: 'Planner' });
    expect(stopAt(command, [])).not.toHaveProperty('send');
    expect(stopAt(inMode(feature, 'coordinated'), [0])).toMatchObject({
      active: 'Feature delivery coordinator',
      tools: ['read', 'search', 'agent', 'todo'],
    });
  });

  it('stops where a branch leads nowhere', () => {
    const open = changed(feature, (p) => {
      for (const edge of first(p.flows).edges) if (edge.kind === 'approved') delete edge.to;
    });
    expect(follow(planOf(open), [0, 0]).place.type).toBe('open');
  });
});

describe('what an agent can do', () => {
  const workerOf = (change: (agent: Project['agents'][number]) => void) => {
    const project = changed(feature, (p) => change(first(p.agents)));
    return first(explainFor(project).workers(project, planWorkflow(project)));
  };
  it('follows its tools', () => {
    expect(workerOf(() => {})).toMatchObject({
      read: 'yes',
      change: 'no',
      run: 'no',
      outside: 'no',
    });
    // A command can change files and use the network.
    expect(
      workerOf((agent) => {
        agent.tools = ['execute'];
      }),
    ).toMatchObject({ read: 'commands', change: 'commands', run: 'yes', outside: 'commands' });
  });
  it('never says no when a tool is not known', () => {
    const worker = workerOf((agent) => {
      agent.otherTools = ['some/tool'];
    });
    expect(worker).toMatchObject({ change: 'unknown', run: 'unknown', outside: 'unknown' });
    expect(worker.notes[0]).toContain('some/tool');
  });
  it('names MCP servers as places outside', () => {
    const project = changed(feature, (p) => {
      p.mcpServers.push({ id: 'jira', name: 'jira', connection: { type: 'existing' } });
      first(p.agents).mcp = [{ serverId: 'jira', tools: '*' }];
    });
    const [worker] = explainFor(project).workers(project, planWorkflow(project));
    expect(worker).toMatchObject({ outside: 'yes', places: ['jira'], change: 'unknown' });
  });
});
