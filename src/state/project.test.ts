import { beforeEach, describe, expect, it } from 'vitest';
import { compile } from '@/core/compile/compile';
import { extract } from '@/core/edit/clip';
import { mainFlow } from '@/core/edit/flow';
import { groupCardId } from '@/core/edit/groups';
import { newProject } from '@/core/edit/items';
import { parseProject } from '@/core/model/parse';
import { projectFromText, projectToText } from '@/storage/files';
import { canvasIds, select, useCanvas } from './canvas';
import * as store from './project';

beforeEach(() => store.openProject(newProject('test')));
const past = () => store.useProject.temporal.getState().pastStates.length;

/** The same numbers every run, so a failure can be repeated. */
function random(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * max);
  };
}

/** One random edit. Some do nothing, for example a connection that is not allowed. */
function act(pick: (max: number) => number) {
  const project = store.shownProject();
  const flow = mainFlow(project);
  const one = <T>(list: T[]) => list[pick(list.length)];
  const node = one(flow.nodes)?.id ?? '';
  const agent = one(project.agents)?.id ?? '';
  const skill = one(project.skills);
  const instruction = one(project.instructions)?.id;
  const kind = one(['agent', 'prompt', 'skill', 'mcp'] as const) ?? 'agent';
  const server = one(project.mcpServers)?.id;
  const step = one(flow.nodes.filter((item) => item.type === 'prompt'))?.id ?? '';
  const part = one(store.currentProject().flows.slice(1))?.id;
  const group = one(flow.groups)?.id ?? '';
  const hasExpect = flow.nodes.find((item) => item.id === node)?.type !== 'subflow';
  const text = one(['', 'Some text', '# Heading\n- item']) ?? '';
  const actions = [
    () => store.addStep({ kind }, { after: node }),
    () => store.addStep({ kind }, { edgeId: one(flow.edges)?.id ?? '' }),
    () => store.addStep({ kind }, { at: { x: pick(900), y: pick(900) } }),
    () => store.attach(agent, { kind: 'instruction', ...(instruction && { id: instruction }) }),
    () => store.attach(agent, { kind: 'instruction' }),
    () => store.attach(agent, skill ? { kind: skill.kind, id: skill.id } : { kind: 'prompt' }),
    () => store.placeInstruction(undefined, { x: pick(900), y: 400 }),
    () => store.connect(node, one(flow.nodes)?.id ?? ''),
    () => store.move({ [node]: { x: pick(900), y: pick(900) } }),
    () => store.rename(agent, `Name ${pick(99)}`),
    () => store.detach(agent, instruction ?? ''),
    () => store.remove([one(canvasIds(project)) ?? '']),
    () => store.remove([], [one(flow.edges)?.id ?? '']),
    () => store.deleteItem(skill?.id ?? ''),
    () => store.renameProject(`Project ${pick(99)}`),
    () => store.setField({ list: 'agents', id: agent }, one(['role', 'model']) ?? '', text),
    () =>
      hasExpect && store.setField({ list: 'steps', id: node }, 'expect', pick(2) ? 'A plan' : ''),
    () => store.setTool(agent, one(['read', 'edit', 'web'] as const) ?? 'read', pick(2) === 1),
    () => store.attach(agent, { kind: 'mcp', ...(server && { id: server }) }),
    () => store.setServerTools(agent, server ?? '', pick(2) ? '*' : ['find']),
    () => store.deleteItem(server ?? ''),
    () => store.changeScope(instruction ?? '', { type: 'files', applyTo: '**/*.ts' }),
    () => store.changeScope(instruction ?? '', { type: 'repository' }),
    () => store.moveUp(agent, skill?.id ?? ''),
    () => step && store.savePrompt(step),
    () => store.setMode(pick(2) ? 'guided' : 'command'),
    () => !store.isInSubflow() && store.addStep({ kind: 'subflow' }, { after: node }),
    () =>
      !store.isInSubflow() && part && store.addStep({ kind: 'subflow', id: part }, { after: node }),
    () => store.showFlow(part ?? null),
    () => store.showFlow(null),
    () => pick(4) === 0 && store.deleteItem(part ?? ''),
    () => store.group([node, one(flow.nodes)?.id ?? '']),
    () => store.changeGroup(group, { collapsed: pick(2) === 1 }),
    () => store.move({ [groupCardId(group)]: { x: pick(900), y: pick(900) } }),
    () => pick(3) === 0 && store.ungroup([group]),
    () => {
      const clip = extract(project, canvasIds(project));
      const hasPart = clip && mainFlow(clip).nodes.some((item) => item.type === 'subflow');
      if (clip && pick(4) === 0 && !(hasPart && store.isInSubflow())) {
        store.paste(clip, { x: 0, y: 100 });
      }
    },
  ];
  one(actions)?.();
}

describe('history', () => {
  it.each(Array.from({ length: 24 }, (_, i) => i + 1))(
    '50 mixed actions undo and redo exactly (seed %i)',
    (seed) => {
      const pick = random(seed);
      const start = store.currentProject();
      const states = [start];
      while (states.length <= 50) {
        act(pick);
        store.endTyping();
        const now = store.currentProject();
        const result = parseProject(structuredClone(now));
        expect(result.ok ? [] : result.errors).toEqual([]);
        expect(() => compile(now)).not.toThrow();
        // The main workflow stays first, whatever is on the canvas.
        expect(now.flows[0]?.id).toBe('main');
        if (now !== states.at(-1)) states.push(now);
      }
      expect(past()).toBe(50);
      const end = store.currentProject();
      for (const expected of states.slice(0, -1).reverse()) {
        store.undo();
        expect(store.currentProject()).toEqual(expected);
      }
      expect(store.currentProject()).toEqual(start);
      for (let i = 0; i < 50; i++) store.redo();
      expect(store.currentProject()).toEqual(end);
      expect(projectFromText(projectToText(end))).toEqual({ ok: true, project: end });
    },
  );

  it('counts typing in one field as one step', () => {
    store.addStep({ kind: 'agent' }, { after: 'start' });
    const id = store.currentProject().agents[0]?.id ?? '';
    for (const name of ['P', 'Pl', 'Plan']) store.rename(id, name);
    expect(past()).toBe(2);
    store.endTyping();
    store.rename(id, 'Plans');
    expect(past()).toBe(3);
    store.undo();
    store.undo();
    expect(store.currentProject().agents[0]?.name).toBe('Agent');
    store.redo();
    expect(store.currentProject().agents[0]?.name).toBe('Plan');
  });

  it('forgets the history when another project is opened', () => {
    store.addStep({ kind: 'agent' }, { after: 'start' });
    store.openProject(newProject('other'));
    store.undo();
    expect(store.currentProject().id).toBe('other');
  });
});

it('drops items from the selection when they disappear', () => {
  const id = store.addStep({ kind: 'agent' }, { after: 'start' });
  select(['start', id]);
  store.undo();
  expect(useCanvas.getState().nodes).toEqual(['start']);
});

describe('an open sub-flow', () => {
  const opened = () => {
    store.addStep({ kind: 'subflow' }, { edgeId: 'first' });
    const id = store.currentProject().flows[1]?.id ?? '';
    store.showFlow(id);
    return id;
  };

  it('gets the edits, and hides the instructions for the whole project', () => {
    store.placeInstruction(undefined, { x: 0, y: 400 });
    opened();
    expect(canvasIds(store.shownProject())).toHaveLength(2);
    store.addStep({ kind: 'prompt' }, {});
    expect(store.currentProject().flows.map((flow) => flow.nodes.length)).toEqual([3, 3]);
    store.setMode('guided');
    expect(store.currentProject().flows.map((flow) => flow.mode)).toEqual(['guided', 'command']);
  });

  it('closes when it disappears or another project is opened', () => {
    const id = opened();
    store.deleteItem(id);
    expect(store.isInSubflow()).toBe(false);
    opened();
    store.openProject(newProject('other'));
    expect(store.isInSubflow()).toBe(false);
  });

  it('opens again when undo changes it', () => {
    const id = opened();
    store.addStep({ kind: 'prompt' }, {});
    store.showFlow(null);
    store.undo();
    expect(store.useOpenFlow.getState().flowId).toBe(id);
    store.undo();
    expect(store.isInSubflow()).toBe(false);
  });
});
