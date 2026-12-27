import { changeScope, setField, setMode, setTool, update } from '../edit/fields.ts';
import { limitLoops } from '../edit/fixes.ts';
import {
  changeExit,
  GAP,
  mainFlow,
  type NewId,
  positionsOf,
  removeBranch,
  widthOf,
  withFlow,
  withPositions,
  type XY,
} from '../edit/flow.ts';
import {
  attach,
  canRemove,
  deleteItem,
  detach,
  freeExit,
  freeSlug,
  remove,
  workBefore,
} from '../edit/items.ts';
import { unique } from '../edit/names.ts';
import {
  branchLimits,
  DEFAULT_ATTEMPTS,
  exitName,
  exitsOf,
  hasOneNext,
  runningOrder,
} from '../model/graph.ts';
import {
  type Flow,
  type FlowEdge,
  type FlowNode,
  type Instruction,
  type Project,
  projectSchema,
} from '../model/project.ts';
import type { Change, ChangeOf, StepChange } from './changes.ts';
import { find, type RefKind, type Unit } from './units.ts';

/** Why a change cannot be made, in words that also help the AI to correct it. */
class Refused extends Error {}
const refuse = (reason: string): never => {
  throw new Refused(reason);
};

export type Applied = {
  project: Project;
  /** Why some changes were not made, by the key of the change. */
  failed: Map<string, string>;
  /** Changes that made no difference, because it is like that already. */
  idle: Set<string>;
  /** The real IDs of what was created, by kind and the ID in the answer. */
  ids: Map<string, string>;
};

const kindNames: Record<RefKind, string> = {
  agent: 'agent',
  instruction: 'instruction',
  skill: 'skill',
  server: 'MCP server',
  step: 'step',
};

/** The way out of a step that is called this. Without a name, the only one that is free. */
function exitCalled(flow: Flow, node: FlowNode, name: string | undefined): FlowEdge | undefined {
  const exits = exitsOf(flow, node.id);
  if (!name) return undefined;
  const same = (edge: FlowEdge) => exitName(edge).toLowerCase() === name.trim().toLowerCase();
  return exits.find(same) ?? exits.find((edge) => edge.id === name);
}

/** Leads a way out of a step to another step. Loops get their limits at the very end. */
function lead(project: Project, line: FlowEdge, to: string, attempts?: number): Project {
  const flow = mainFlow(project);
  const { maxAttempts, ...rest } = line;
  const limit = attempts ?? (line.to === to ? maxAttempts : undefined);
  if (line.to === to && limit === maxAttempts) return project;
  const next: FlowEdge = { ...rest, to, ...(limit && { maxAttempts: limit }) };
  const edges = flow.edges.some((edge) => edge.id === line.id)
    ? flow.edges.map((edge) => (edge.id === line.id ? next : edge))
    : [...flow.edges, next];
  return withFlow(project, { edges });
}

const targetsOf = (change: StepChange) =>
  (change.kind === 'gate'
    ? [change.approved, change.rejected]
    : 'branches' in change
      ? change.branches.map((branch) => branch.to)
      : [change.next]
  ).filter((to) => to !== undefined);

function checkEnds(flow: Flow, from: string, to: string) {
  const type = (id: string) => flow.nodes.find((node) => node.id === id)?.type;
  if (from === to) refuse('A step cannot lead to itself');
  if (type(from) === 'end') refuse('End is the last step, so nothing can come after it');
  if (type(to) === 'start') refuse('Nothing can lead to Start');
}

/** Applies changes in an order that works, whatever order they were written in. */
class Session {
  project: Project;
  original: Project;
  ids = new Map<string, string>();
  /** Steps that were added, by their real IDs. */
  added: string[] = [];
  newId: NewId;

  constructor(project: Project, newId: NewId) {
    this.project = project;
    this.original = project;
    this.newId = newId;
  }

  id(kind: RefKind, ref: string): string {
    const lower = ref.toLowerCase();
    const byType = mainFlow(this.project).nodes.find(
      (node) => node.type === lower && (lower === 'start' || lower === 'end'),
    );
    const made = this.ids.get(`${kind} ${ref}`);
    const id = made ?? find(this.project, { kind, id: ref }) ?? (kind === 'step' && byType?.id);
    return id || refuse(`There is no ${kindNames[kind]} "${ref}"`);
  }

  private make(kind: RefKind, ref: string): string {
    if (this.ids.has(`${kind} ${ref}`)) refuse(`The ID "${ref}" is used for two new items`);
    if (find(this.project, { kind, id: ref }) === ref) refuse(`The ID "${ref}" is already used`);
    const id = this.newId();
    this.ids.set(`${kind} ${ref}`, id);
    return id;
  }

  private add(change: Extract<Change, { do: 'add' }>) {
    const { project } = this;
    switch (change.type) {
      case 'agent': {
        const instructionIds = change.instructions.map((ref) => this.id('instruction', ref));
        const skillIds = change.skills.map((ref) => this.id('skill', ref));
        const names = project.agents.map((item) => item.name);
        const agent = {
          id: this.make('agent', change.id),
          slug: freeSlug(project, 'agents', change.name, 'agent'),
          name: unique(change.name, names, ' '),
          description: change.description,
          role: change.role,
          instructionIds: [],
          skillIds: [],
          tools: [...new Set(change.tools)],
          mcp: [],
          ...(change.boundaries && { boundaries: change.boundaries }),
          ...(change.outputFormat && { outputFormat: change.outputFormat }),
        };
        this.project = { ...project, agents: [...project.agents, agent] };
        for (const id of instructionIds) this.attach(agent.id, 'instruction', id);
        for (const id of skillIds) this.attach(agent.id, 'skill', id);
        return;
      }
      case 'instruction': {
        const titles = project.instructions.map((item) => item.title);
        const instruction: Instruction = {
          id: this.make('instruction', change.id),
          slug: freeSlug(project, 'instructions', change.name, 'instruction'),
          title: unique(change.name, titles, ' '),
          body: change.text,
          scope: scopeOf(change.scope, change.files),
        };
        this.project = { ...project, instructions: [...project.instructions, instruction] };
        return;
      }
      case 'skill':
      case 'command': {
        const kind = change.type === 'command' ? 'prompt' : 'skill';
        const titles = project.skills.map((item) => item.title);
        const skill = {
          id: this.make('skill', change.id),
          slug: freeSlug(project, 'skills', change.name, kind),
          title: unique(change.name, titles, ' '),
          kind,
          description: change.description,
          body: change.text,
        } as const;
        this.project = { ...project, skills: [...project.skills, skill] };
        return;
      }
      case 'server': {
        if (project.mcpServers.some((item) => item.name === change.name)) {
          refuse(`There is already an MCP server "${change.name}"`);
        }
        const id = this.make('server', change.id);
        const server = { id, name: change.name, connection: { type: 'existing' as const } };
        this.project = { ...project, mcpServers: [...project.mcpServers, server] };
        return;
      }
      case 'step':
        this.addStep(change);
    }
  }

  private addStep(change: StepChange) {
    const flow = mainFlow(this.project);
    const uses =
      change.kind === 'agent'
        ? this.id('agent', change.agent)
        : change.kind === 'skill'
          ? this.id('skill', change.skill)
          : change.kind === 'mcp'
            ? this.id('server', change.server)
            : '';
    let line: FlowEdge | undefined;
    if (change.after) {
      const after = flow.nodes.find((node) => node.id === this.id('step', change.after ?? ''));
      if (!after) return;
      if (after.type === 'end') refuse('End is the last step, so nothing can come after it');
      line = change.branch ? exitCalled(flow, after, change.branch) : freeExit(flow, after);
      if (!line) {
        refuse(
          change.branch
            ? `"${change.after}" has no branch "${change.branch}"`
            : `"${change.after}" has several branches, so "branch" must say which one`,
        );
      }
    }
    for (const to of targetsOf(change)) {
      if (to === change.id) refuse('A step cannot lead to itself');
      if (to.toLowerCase() === 'start') refuse('Nothing can lead to Start');
    }
    const id = this.make('step', change.id);
    const ends = [line?.from, line?.to].map((end) => flow.nodes.find((n) => n.id === end)?.groupId);
    const base = { id, ...(ends[0] && ends[0] === ends[1] && { groupId: ends[0] }) };
    const node = nodeFrom(change, base, uses);
    const exits = this.exitsFor(flow, change, id, line);
    const edges = flow.edges.map((edge) => (edge.id === line?.id ? { ...edge, to: id } : edge));
    // A step that led nowhere gets its first line.
    if (line && !flow.edges.includes(line)) edges.push({ ...line, id: this.newId(), to: id });
    this.project = withFlow(this.project, {
      nodes: [...flow.nodes, node],
      edges: [...edges, ...exits],
    });
    this.added.push(id);
  }

  /** The first way out that names no step takes over the line the step was placed on. */
  private exitsFor(flow: Flow, change: StepChange, from: string, line: FlowEdge | undefined) {
    const next = line?.to;
    const exit = (
      kind: FlowEdge['kind'],
      to: string | undefined,
      rest: Partial<FlowEdge> = {},
    ) => ({
      id: this.newId(),
      from,
      kind,
      ...rest,
      ...(to && { to }),
    });
    if (change.kind === 'gate') {
      const back = change.rejected ? undefined : workBefore(flow, line);
      return [
        exit('approved', change.approved ? undefined : next),
        exit('rejected', back, back ? { maxAttempts: DEFAULT_ATTEMPTS } : {}),
      ];
    }
    if (change.kind === 'decision' || change.kind === 'ask') {
      const heir = change.branches.find((branch) => !branch.to);
      const names = change.branches.map((branch) => branch.name.toLowerCase());
      if (new Set(names).size < names.length) refuse('Two branches have the same name');
      if (change.branches.filter((branch) => branch.otherwise).length > 1) {
        refuse('Only one branch can be "otherwise"');
      }
      // "Otherwise" is always read last.
      return change.branches
        .toSorted((a, b) => Number(!!a.otherwise) - Number(!!b.otherwise))
        .map((branch) =>
          exit('branch', branch === heir ? next : undefined, {
            label: branch.name,
            ...(branch.condition && !branch.otherwise && { condition: branch.condition }),
            ...(branch.otherwise && { otherwise: true }),
          }),
        );
    }
    return next && !change.next ? [exit('next', next)] : [];
  }

  /**
   * Leads the ways out of a new step to the steps it names, when all steps exist. A step that is
   * not there leaves the way open, which the check of the project reports.
   */
  link(change: StepChange) {
    const from = this.ids.get(`step ${change.id}`);
    if (!from) return;
    const go = (name: string | undefined, to: string | undefined, attempts?: number) => {
      if (!to) return;
      const flow = mainFlow(this.project);
      const node = flow.nodes.find((item) => item.id === from);
      let target: string;
      try {
        target = this.id('step', to);
      } catch {
        return;
      }
      const type = flow.nodes.find((item) => item.id === target)?.type;
      if (!node || target === from || type === 'start') return;
      const line = hasOneNext(node) ? freeExit(flow, node) : exitCalled(flow, node, name);
      if (line) this.project = lead(this.project, own(line, this.newId), target, attempts);
    };
    if (change.kind === 'gate') {
      go('Approved', change.approved);
      go('Rejected', change.rejected);
    } else if (change.kind === 'decision' || change.kind === 'ask') {
      for (const { name, to, attempts } of change.branches) go(name, to, attempts);
    } else go(undefined, change.next);
  }

  private attach(agentId: string, kind: 'instruction' | 'skill' | 'mcp', id: string) {
    this.project = attach(this.project, agentId, { kind, id }, this.newId);
  }

  private update(change: Extract<Change, { do: 'update' }>) {
    const { project } = this;
    if (change.type === 'workflow') {
      const at = { list: 'flows' as const, id: mainFlow(project).id };
      const { mode, ...texts } = change.set;
      this.setFields(at, texts);
      if (mode) this.project = setMode(this.project, mode);
      return;
    }
    const id = this.id(change.type, change.id);
    if (change.type === 'agent') {
      const { tools, ...texts } = change.set;
      this.setFields({ list: 'agents', id }, texts);
      if (tools) {
        const old = project.agents.find((agent) => agent.id === id)?.tools ?? [];
        const kept = old.filter((tool) => tools.includes(tool));
        const next = [...new Set([...kept, ...tools])];
        if (next.join() !== old.join()) {
          this.project = update(this.project, { list: 'agents', id }, { tools: next });
        }
      }
    } else if (change.type === 'instruction') {
      const { name, text, scope, files } = change.set;
      this.setFields({ list: 'instructions', id }, { title: name, body: text });
      const old = project.instructions.find((item) => item.id === id)?.scope;
      const type = scope ?? (files ? 'files' : undefined);
      const next =
        type && scopeOf(type, files || (old?.type === 'files' ? old.applyTo : undefined));
      if (next && JSON.stringify(next) !== JSON.stringify(old)) {
        this.project = changeScope(this.project, id, next);
      }
    } else if (change.type === 'skill') {
      const { name, description, text } = change.set;
      this.setFields({ list: 'skills', id }, { title: name, description, body: text });
    } else this.updateStep(id, change.set);
  }

  private updateStep(id: string, set: ChangeOf<'update step'>['set']) {
    const node = mainFlow(this.project).nodes.find((item) => item.id === id);
    if (!node) return;
    const fields: Record<FlowNode['type'], string[]> = {
      start: [],
      end: [],
      agent: ['name', 'agent', 'task', 'expect'],
      prompt: ['name', 'text', 'expect'],
      skill: ['task', 'expect'],
      mcp: ['tool', 'task', 'expect'],
      decision: ['question'],
      ask: ['question'],
      gate: ['name', 'checklist', 'strength'],
      subflow: [],
    };
    const wrong = Object.keys(set).filter((field) => !fields[node.type].includes(field));
    if (wrong.length > 0) refuse(`A step of kind "${node.type}" has no ${wrong.join(' or ')}`);
    const { name, agent, checklist, strength, ...texts } = set;
    const at = { list: 'steps' as const, id };
    this.setFields(at, { title: name, ...texts });
    const rest = {
      ...(agent && { agentId: this.id('agent', agent) }),
      ...(checklist && { checklist }),
      ...(strength && { strength }),
    };
    if (Object.keys(rest).length > 0)
      this.project = update(this.project, at, rest as Partial<FlowNode>);
  }

  private setFields(at: Parameters<typeof setField>[1], texts: Record<string, string | undefined>) {
    for (const [field, value] of Object.entries(texts)) {
      if (value !== undefined) this.project = setField(this.project, at, field, value);
    }
  }

  private remove(change: Extract<Change, { do: 'remove' }>) {
    const { project } = this;
    if (change.type === 'branch') {
      const flow = mainFlow(project);
      const node = flow.nodes.find((item) => item.id === this.id('step', change.id));
      const line = node && exitCalled(flow, node, change.branch);
      if (line?.kind !== 'branch') return refuse(`There is no branch "${change.branch}"`);
      this.project = removeBranch(project, line.id);
      if (this.project === project) refuse('A step needs at least two branches');
      return;
    }
    const old = find(this.original, { kind: change.type, id: change.id });
    const isGone = old && !find(project, { kind: change.type, id: old });
    // An agent goes with its last step, so both can be in one answer.
    if (isGone) return;
    const id = this.id(change.type, change.id);
    if ('from' in change && change.from) {
      this.project = detach(project, this.id('agent', change.from), id);
    } else if (change.type === 'step') {
      if (!canRemove(project, id)) refuse('Start and End always stay');
      this.project = remove(project, [id]);
    } else this.project = deleteItem(project, id);
  }

  private attachTo(change: Extract<Change, { do: 'attach' }>) {
    const agentId = this.id('agent', change.agent);
    if (change.type === 'tool') {
      this.project = setTool(this.project, agentId, change.id, true);
      return;
    }
    const id = this.id(change.type, change.id);
    if (change.type !== 'server') return this.attach(agentId, change.type, id);
    const mcp = this.project.agents.find((agent) => agent.id === agentId)?.mcp ?? [];
    const entry = { serverId: id, tools: change.tools ?? ('*' as const) };
    const at = { list: 'agents' as const, id: agentId };
    this.project = update(this.project, at, {
      mcp: mcp.some((item) => item.serverId === id)
        ? mcp.map((item) => (item.serverId === id ? entry : item))
        : [...mcp, entry],
    });
  }

  private connect(change: ChangeOf<'connect'>) {
    const from = this.id('step', change.from);
    const to = this.id('step', change.to);
    checkEnds(mainFlow(this.project), from, to);
    const node = mainFlow(this.project).nodes.find((item) => item.id === from);
    if (!node) return;
    let line: FlowEdge | undefined;
    if (hasOneNext(node)) line = freeExit(mainFlow(this.project), node);
    else {
      const exits = exitsOf(mainFlow(this.project), from);
      const open = exits.filter((edge) => !edge.to);
      line = change.branch
        ? exitCalled(mainFlow(this.project), node, change.branch)
        : (exits.find((edge) => edge.to === to) ?? (open.length === 1 ? open[0] : undefined));
      if (!line && change.branch && (node.type === 'decision' || node.type === 'ask')) {
        if (exits.length >= branchLimits[node.type][1]) refuse('This step has too many branches');
        line = { id: this.newId(), from, kind: 'branch', label: change.branch };
        const { edges } = mainFlow(this.project);
        const last = edges.findIndex((edge) => edge.from === from && edge.otherwise);
        this.project = withFlow(this.project, {
          edges: last < 0 ? [...edges, line] : edges.toSpliced(last, 0, line),
        });
      }
    }
    if (!line) return refuse(`"branch" must say which way out of "${change.from}" to use`);
    const { id } = line;
    this.project = lead(this.project, own(line, this.newId), to, change.attempts);
    const { condition, otherwise } = change;
    if (line.kind === 'branch' && (condition !== undefined || otherwise !== undefined)) {
      this.project = changeExit(this.project, id, {
        ...(condition !== undefined && { condition }),
        ...(otherwise !== undefined && { otherwise }),
      });
    }
  }

  run(change: Change) {
    switch (change.do) {
      case 'add':
        return this.add(change);
      case 'update':
        return this.update(change);
      case 'attach':
        return this.attachTo(change);
      case 'remove':
        return this.remove(change);
      case 'connect':
        return this.connect(change);
    }
  }
}

/** `freeExit` gives a line without an ID when a step does not lead anywhere yet. */
const own = (line: FlowEdge, newId: NewId): FlowEdge => (line.id ? line : { ...line, id: newId() });

function scopeOf(scope: 'agents' | 'project' | 'files', files?: string): Instruction['scope'] {
  if (scope === 'agents') return { type: 'attached' };
  if (scope === 'project') return { type: 'repository' };
  return files
    ? { type: 'files', applyTo: files }
    : refuse('"files" must give the file pattern, such as "src/**/*.ts"');
}

function nodeFrom(
  change: StepChange,
  base: { id: string; groupId?: string },
  itemId: string,
): FlowNode {
  const expect = 'expect' in change && change.expect ? { expect: change.expect } : {};
  switch (change.kind) {
    case 'agent':
      return {
        ...base,
        type: 'agent',
        agentId: itemId,
        task: change.task,
        ...(change.name && { title: change.name }),
        ...expect,
      };
    case 'prompt':
      return { ...base, type: 'prompt', title: change.name, text: change.text, ...expect };
    case 'skill':
      return {
        ...base,
        type: 'skill',
        skillId: itemId,
        ...(change.task && { task: change.task }),
        ...expect,
      };
    case 'mcp': {
      const { tool, task } = change;
      return { ...base, type: 'mcp', serverId: itemId, tool, task, ...expect };
    }
    case 'gate': {
      const { name: title, checklist, strength } = change;
      return { ...base, type: 'gate', title, checklist, strength };
    }
    default:
      return { ...base, type: change.kind, question: change.question };
  }
}

/** Space for a card with branches, so that two steps never lie on each other. */
const ROOM = 170;

/** Gives new steps a place after the step before them, and moves later steps to make room. */
function arrange(project: Project, added: string[]): Project {
  const isNew = new Set(added);
  if (isNew.size === 0) return project;
  const flow = mainFlow(project);
  const places = { ...positionsOf(project) };
  const order = runningOrder(flow);
  const rank = new Map(order.map((node, i) => [node.id, i]));
  const width = (id: string) => widthOf(flow.nodes.find((node) => node.id === id)?.type ?? 'end');
  const placed = new Set(flow.nodes.filter((node) => !isNew.has(node.id)).map((node) => node.id));
  const isForward = (edge: FlowEdge) =>
    edge.to !== undefined && (rank.get(edge.to) ?? 0) > (rank.get(edge.from) ?? 0);
  const height = (id: string) => {
    const type = flow.nodes.find((node) => node.id === id)?.type;
    if (type === 'decision' || type === 'ask') return 110 + 38 * exitsOf(flow, id).length;
    return type === 'agent' || type === 'gate' ? 140 : 90;
  };
  const overlaps = (id: string, at: XY) =>
    [...placed].some((other) => {
      const place = places[other];
      return (
        place !== undefined &&
        other !== id &&
        at.x < place.x + width(other) + GAP / 2 &&
        place.x < at.x + width(id) + GAP / 2 &&
        Math.abs(at.y - place.y) < (height(other) + height(id)) / 2 + 30
      );
    });
  const moved = new Set<string>();
  const loose = flow.nodes.filter((node) => isNew.has(node.id) && !rank.has(node.id));
  for (const node of [...order, ...loose]) {
    const { id } = node;
    const lines = flow.edges.filter((edge) => edge.to === id && isForward(edge));
    const before = lines.flatMap((edge) => {
      const place = places[edge.from];
      return placed.has(edge.from) && place ? [{ edge, place }] : [];
    });
    const least = Math.max(...before.map(({ edge, place }) => place.x + width(edge.from) + GAP));
    if (!isNew.has(id)) {
      // Only what comes after a new step moves.
      const old = places[id];
      const isPushed = before.some(({ edge }) => isNew.has(edge.from) || moved.has(edge.from));
      if (old && isPushed && old.x < least) {
        places[id] = { x: least, y: old.y };
        moved.add(id);
      }
      continue;
    }
    const [first] = before;
    const bottom = Math.max(0, ...[...placed].map((other) => places[other]?.y ?? 0));
    let at: XY = { x: 0, y: bottom + ROOM };
    if (first) {
      const from = exitsOf(flow, first.edge.from);
      const i = from.findIndex((edge) => edge.id === first.edge.id);
      const isGate = flow.nodes.find((n) => n.id === first.edge.from)?.type === 'gate';
      const spread = isGate ? i * ROOM : (i - (from.length - 1) / 2) * ROOM;
      at = { x: least, y: first.place.y + spread };
    }
    places[id] = at;
    placed.add(id);
    moved.add(id);
  }
  // Only now, because the steps after a new one have moved to the right to make room.
  for (const { id } of [...order, ...loose]) {
    const at = places[id];
    if (!isNew.has(id) || !at) continue;
    let { y } = at;
    while (overlaps(id, { x: at.x, y })) y += 40;
    places[id] = { x: at.x, y };
  }
  return withPositions(project, Object.fromEntries([...moved].map((id) => [id, places[id] as XY])));
}

const rankOf = ({ change }: Unit) => {
  if (change.do === 'add') return change.type === 'agent' ? 1 : change.type === 'step' ? 2 : 0;
  return { update: 3, attach: 4, remove: 5, connect: 6 }[change.do];
};

/**
 * Applies the chosen changes to the first workflow and the library. A change that cannot be made,
 * or that would give a project that cannot be opened again, is left out with a reason. `newId`
 * gives the IDs for one change, so that they stay the same whatever else is chosen.
 */
export function applyUnits(
  project: Project,
  units: Unit[],
  chosen: ReadonlySet<string>,
  newId: (key: string) => NewId,
): Applied {
  const failed = new Map<string, string>();
  const idle = new Set<string>();
  const session = new Session(project, () => '');
  /** Returns the reason if it did not work. The project is then as it was before. */
  const attempt = (key: string, action: () => void): string | null => {
    const before = { project: session.project, ids: new Map(session.ids), added: session.added };
    session.newId = makers.get(key) ?? (() => key);
    session.added = [...session.added];
    try {
      action();
      if (session.project === before.project) {
        idle.add(key);
        return null;
      }
      const result = projectSchema.safeParse(session.project);
      if (result.success) return null;
      Object.assign(session, before);
      return result.error.issues[0]?.message ?? 'The result is not valid';
    } catch (error) {
      Object.assign(session, before);
      if (error instanceof Refused) return error.message;
      throw error;
    }
  };
  const makers = new Map(units.map(({ key }) => [key, newId(key)]));
  const ordered = units
    .filter(({ key }) => chosen.has(key))
    .toSorted((a, b) => rankOf(a) - rankOf(b));

  // A step can be placed after one that comes later in the answer.
  let waiting = ordered.filter((unit) => rankOf(unit) === 2);
  const addSteps = () => {
    for (let before = -1; waiting.length > 0 && waiting.length !== before; ) {
      before = waiting.length;
      waiting = waiting.filter(({ key, change }) => {
        const problem = attempt(key, () => session.run(change));
        if (problem) failed.set(key, problem);
        else failed.delete(key);
        return problem;
      });
    }
    for (const { key, change } of ordered) {
      if (failed.has(key) || change.do !== 'add' || change.type !== 'step') continue;
      const problem = attempt(key, () => session.link(change));
      if (problem) failed.set(key, problem);
      idle.delete(key);
    }
  };
  let hasSteps = false;
  for (const unit of ordered) {
    if (rankOf(unit) >= 2 && !hasSteps) {
      hasSteps = true;
      addSteps();
    }
    if (rankOf(unit) === 2) continue;
    const problem = attempt(unit.key, () => session.run(unit.change));
    if (problem) failed.set(unit.key, problem);
  }

  let result = session.project;
  if (result === project) return { project, failed, idle, ids: session.ids };
  if (mainFlow(result).edges !== mainFlow(project).edges) {
    result = withFlow(result, { edges: limitLoops(mainFlow(result)) });
  }
  const here = new Set(mainFlow(result).nodes.map((node) => node.id));
  return {
    project: arrange(
      result,
      session.added.filter((id) => here.has(id)),
    ),
    failed,
    idle,
    ids: session.ids,
  };
}
