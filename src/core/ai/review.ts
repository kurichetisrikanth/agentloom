import { type CompileResult, compile } from '../compile/compile.ts';
import type { NewId } from '../edit/flow.ts';
import { exitName, exitsOf } from '../model/graph.ts';
import type { FlowNode, Project } from '../model/project.ts';
import type { Problem } from '../problems.ts';
import { applyUnits } from './apply.ts';
import type { Change, NumberedChange } from './changes.ts';
import { type Risk, risksOf } from './risks.ts';
import { find, needsOf, type Ref, type Unit, unitsOf, withNeeds } from './units.ts';

export type Detail = { label: string; before?: string; after?: string };

/** One change as it is shown to the user. */
export type Proposal = {
  key: string;
  verb: 'add' | 'change' | 'remove';
  title: string;
  details: Detail[];
  /** Why the user has to choose this one in person. Empty for most changes. */
  risks: Risk[];
  /** The changes it cannot do without, directly or not. */
  needs: string[];
};

export type Review = {
  base: Project;
  units: Unit[];
  proposals: Proposal[];
  /** Changes that cannot be made, in words that can be sent back to the AI. */
  refused: string[];
  /** How many changes ask for something that is already so. */
  idle: number;
  newId: (key: string) => NewId;
};

const verbOf = (change: Change): Proposal['verb'] =>
  change.do === 'add'
    ? 'add'
    : change.do === 'remove' && !('from' in change && change.from)
      ? 'remove'
      : 'change';

const typeNames = {
  agent: 'agent',
  instruction: 'instruction',
  skill: 'skill',
  command: 'command',
  server: 'MCP server',
  step: 'step',
  branch: 'branch',
};
const kindNames = {
  agent: 'step',
  prompt: 'prompt step',
  skill: 'skill step',
  mcp: 'MCP step',
  decision: 'decision',
  ask: 'question',
  gate: 'approval',
};
const modeNames = { command: 'One command', guided: 'Guided', coordinated: 'Coordinated' };
const scopeNames = {
  agents: 'Agents that use it',
  project: 'The whole project',
  files: 'Matching files',
};
const labels: Record<string, string> = {
  name: 'Name',
  description: 'Description',
  role: 'Role',
  boundaries: 'Must not do',
  outputFormat: 'Output format',
  tools: 'Tools',
  text: 'Text',
  scope: 'Applies to',
  files: 'Files',
  task: 'Task',
  question: 'Question',
  tool: 'Tool',
  checklist: 'Checklist',
  strength: 'Strength',
  expect: 'You should get',
  intro: 'Rules for the whole workflow',
  mode: 'Run mode',
  argumentHint: 'Hint for the command',
  agent: 'Agent',
};

const show = (value: unknown): string =>
  Array.isArray(value) ? value.join('\n') : typeof value === 'string' ? value : '';

/** What a step is called. */
export function stepName(project: Project, node: FlowNode | undefined): string {
  if (!node) return 'a step';
  switch (node.type) {
    case 'agent':
      return project.agents.find((item) => item.id === node.agentId)?.name ?? 'an agent';
    case 'skill':
      return project.skills.find((item) => item.id === node.skillId)?.title ?? 'a skill';
    case 'mcp':
      return node.tool;
    case 'subflow':
      return project.flows.find((item) => item.id === node.flowId)?.name ?? 'a sub-flow';
    case 'decision':
    case 'ask':
      return node.question;
    case 'start':
      return 'Start';
    case 'end':
      return 'End';
    default:
      return node.title;
  }
}

/** The current value of a field that an update can change. */
function current(project: Project, ref: Ref | null, field: string): unknown {
  if (!ref) {
    const flow = project.flows[0];
    if (field === 'mode') return flow && modeNames[flow.mode];
    return (flow as Record<string, unknown> | undefined)?.[field];
  }
  const list = {
    agent: project.agents,
    instruction: project.instructions,
    skill: project.skills,
    server: project.mcpServers,
    step: project.flows[0]?.nodes ?? [],
  }[ref.kind] as (Record<string, unknown> & { id: string })[];
  const item = list.find((entry) => entry.id === ref.id);
  if (!item) return undefined;
  if (ref.kind === 'step' && field === 'agent') {
    return project.agents.find((agent) => agent.id === item.agentId)?.name;
  }
  if (field === 'scope' || field === 'files') {
    const scope = item.scope as Project['instructions'][number]['scope'];
    if (field === 'files') return scope.type === 'files' ? scope.applyTo : '';
    return scopeNames[
      scope.type === 'attached' ? 'agents' : scope.type === 'repository' ? 'project' : 'files'
    ];
  }
  const own = { name: ref.kind === 'agent' ? 'name' : 'title', text: 'body' }[field] ?? field;
  return item[own] ?? item[field];
}

/** Says what a change does. `after` is the project with every change, `ids` where to find things. */
function describe(
  { change }: Unit,
  before: Project,
  after: Project,
  ids: Map<string, string>,
): Pick<Proposal, 'title' | 'details'> {
  const where = (ref: Ref) => {
    const made = ids.get(`${ref.kind} ${ref.id}`);
    if (made) return { project: after, id: made };
    const id = find(before, ref) ?? ref.id;
    const isStep = ref.kind === 'step' && ['start', 'end'].includes(id.toLowerCase());
    const byType = before.flows[0]?.nodes.find((node) => node.type === id.toLowerCase());
    return { project: before, id: (isStep && byType?.id) || id };
  };
  const nameOf = (ref: Ref): string => {
    const { project, id } = where(ref);
    if (ref.kind === 'step') {
      const node = project.flows[0]?.nodes.find((item) => item.id === id);
      return node ? stepName(project, node) : ref.id;
    }
    return show(current(project, { kind: ref.kind, id }, 'name')) || ref.id;
  };
  const step = (id: string) => nameOf({ kind: 'step', id });
  const texts = (values: Record<string, unknown>): Detail[] =>
    Object.entries(values).flatMap(([field, value]) => {
      const label = labels[field];
      return label && show(value) ? [{ label, after: show(value) }] : [];
    });

  if (change.do === 'connect') {
    const branch = change.branch ? `, when "${change.branch}"` : '';
    const node = before.flows[0]?.nodes.find(
      (item) => item.id === where({ kind: 'step', id: change.from }).id,
    );
    const old = exitsOf(before.flows[0] ?? { edges: [] }, node?.id ?? '').find(
      (edge) =>
        edge.kind === 'next' || exitName(edge).toLowerCase() === change.branch?.toLowerCase(),
    );
    const target = before.flows[0]?.nodes.find((item) => item.id === old?.to);
    return {
      title: `Lead ${step(change.from)} to ${step(change.to)}${branch}`,
      details: [
        ...(target ? [{ label: 'Before', after: `It led to ${stepName(before, target)}.` }] : []),
        ...(change.condition ? [{ label: 'Condition', after: change.condition }] : []),
        ...(change.attempts ? [{ label: 'At most', after: `${change.attempts} times` }] : []),
      ],
    };
  }
  if (change.do === 'attach') {
    const agent = nameOf({ kind: 'agent', id: change.agent });
    if (change.type === 'tool')
      return { title: `Give ${agent} the tool ${change.id}`, details: [] };
    const item = nameOf({ kind: change.type, id: change.id });
    if (change.type === 'server') {
      const tools = change.tools?.join(', ') ?? 'every tool';
      return {
        title: `Give ${agent} the MCP server ${item}`,
        details: [{ label: 'Tools', after: tools }],
      };
    }
    return { title: `Attach ${item} to ${agent}`, details: [] };
  }
  if (change.do === 'remove') {
    if (change.type === 'branch') {
      return { title: `Remove the branch "${change.branch}" of ${step(change.id)}`, details: [] };
    }
    const name = nameOf({ kind: change.type, id: change.id });
    if ('from' in change && change.from) {
      const agent = nameOf({ kind: 'agent', id: change.from });
      return { title: `Take ${name} off ${agent}`, details: [] };
    }
    const gone = before.agents.filter((item) => !after.agents.some(({ id }) => id === item.id));
    const agent = change.type === 'step' && gone.find((item) => item.name === name);
    return {
      title: `Remove ${typeNames[change.type]} ${name}`,
      details: agent
        ? [{ label: 'Also', after: 'The agent is deleted, because no other step uses it.' }]
        : [],
    };
  }
  if (change.do === 'add') {
    if (change.type !== 'step') {
      const { do: _, type, id: __, name, ...rest } = change;
      const linked =
        'instructions' in change
          ? [
              ...change.instructions.map((id) => nameOf({ kind: 'instruction', id })),
              ...change.skills.map((id) => nameOf({ kind: 'skill', id })),
            ]
          : [];
      const values = {
        ...rest,
        ...('scope' in rest && { scope: scopeNames[rest.scope] }),
        ...('tools' in rest && { tools: rest.tools.join(', ') || 'None' }),
      };
      return {
        title: `Add ${typeNames[type]} ${name}`,
        details: [
          ...texts(values),
          ...(linked.length > 0 ? [{ label: 'Attached', after: linked.join(', ') }] : []),
        ],
      };
    }
    const name = step(change.id);
    const { agent: _, ...rest } = { agent: '', ...change };
    const title =
      'question' in change
        ? change.question
        : change.kind === 'gate' || change.kind === 'prompt'
          ? change.name
          : name;
    const branches = 'branches' in change ? change.branches : [];
    return {
      title: `Add ${kindNames[change.kind]} ${title}`,
      details: [
        ...(change.after
          ? [
              {
                label: 'Place',
                after: `After ${step(change.after)}${change.branch ? `, when "${change.branch}"` : ''}`,
              },
            ]
          : []),
        ...texts({
          ...rest,
          name: undefined,
          question: undefined,
          text: 'text' in rest && rest.text,
        }),
        ...branches.map((branch) => ({
          label: `Branch ${branch.name}`,
          after: [
            branch.otherwise ? 'In every other case' : branch.condition,
            branch.to && `Leads to ${step(branch.to)}`,
          ]
            .filter(Boolean)
            .join('. '),
        })),
      ],
    };
  }
  const ref: Ref | null =
    change.type === 'workflow'
      ? null
      : { kind: change.type, id: where({ kind: change.type, id: change.id }).id };
  const source =
    ref && change.type !== 'workflow' ? where({ ...ref, id: change.id }).project : before;
  const details = Object.entries(change.set).flatMap(([field, value]): Detail[] => {
    if (value === undefined) return [];
    let next = show(value);
    if (field === 'mode') next = modeNames[value as keyof typeof modeNames];
    if (field === 'scope') next = scopeNames[value as keyof typeof scopeNames];
    if (field === 'agent') next = nameOf({ kind: 'agent', id: next });
    const old = show(current(source, ref, field));
    return next === old ? [] : [{ label: labels[field] ?? field, before: old, after: next }];
  });
  const name =
    change.type === 'workflow' ? 'the workflow' : nameOf({ kind: change.type, id: change.id });
  const [only] = details;
  const what = details.length === 1 && only ? `the ${only.label.toLowerCase()} of ` : '';
  return { title: `Change ${what}${name}`, details };
}

/** Works out what every change would do. Nothing in the project is changed. */
export function reviewChanges(
  base: Project,
  changes: NumberedChange[],
  newId: (key: string) => NewId,
): Review {
  const units = unitsOf(base, changes);
  const needs = needsOf(base, units);
  const all = applyUnits(base, units, new Set(units.map(({ key }) => key)), newId);
  const refused: string[] = [];
  const kept = units.filter(({ key }) => {
    const why = all.failed.get(key);
    // Several changes can come from one, and they fail for the same reason.
    const text = `Change ${Number.parseInt(key, 10)}: ${why}.`;
    if (why && !refused.includes(text)) refused.push(text);
    return !why && !all.idle.has(key);
  });
  const known = new Set(kept.map(({ key }) => key));
  const proposals = kept.map((unit): Proposal => {
    const chain = withNeeds(needs, unit.key);
    const others = new Set([...chain].filter((key) => key !== unit.key));
    const without = applyUnits(base, units, others, newId).project;
    const alone = applyUnits(base, units, chain, newId).project;
    const old = new Set(risksOf(base, without).map(({ id }) => id));
    return {
      key: unit.key,
      verb: verbOf(unit.change),
      ...describe(unit, base, all.project, all.ids),
      risks: risksOf(base, alone).filter(({ id }) => !old.has(id)),
      needs: [...others].filter((key) => known.has(key)),
    };
  });
  return { base, units: kept, proposals, refused, idle: all.idle.size, newId };
}

/** What "accept all" stands for: everything except what the user has to decide in person. */
export function safeKeys({ proposals }: Review): Set<string> {
  const risky = new Set(proposals.filter(({ risks }) => risks.length > 0).map(({ key }) => key));
  return new Set(
    proposals
      .filter(({ key, needs }) => !risky.has(key) && !needs.some((need) => risky.has(need)))
      .map(({ key }) => key),
  );
}

/** Chooses or drops one change, with what it needs or what needs it. */
export function toggle(review: Review, chosen: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(chosen);
  if (chosen.has(key)) {
    next.delete(key);
    for (const { key: other, needs } of review.proposals)
      if (needs.includes(key)) next.delete(other);
    return next;
  }
  if (blockedBy(review, chosen, key).length > 0) return next;
  next.add(key);
  for (const need of review.proposals.find((item) => item.key === key)?.needs ?? []) next.add(need);
  return next;
}

/** Risky changes that have to be chosen first, because choosing this one must not choose them. */
export function blockedBy(review: Review, chosen: ReadonlySet<string>, key: string): Proposal[] {
  const needs = review.proposals.find((item) => item.key === key)?.needs ?? [];
  return review.proposals.filter(
    (item) => needs.includes(item.key) && item.risks.length > 0 && !chosen.has(item.key),
  );
}

export type Outcome = {
  project: Project;
  compiled: CompileResult;
  /** Problems that the project does not have now. */
  problems: Problem[];
  /** Risks that come only from the changes together, so no single change has shown them. */
  hidden: Risk[];
};

/** The project with the chosen changes, and what the user has to know before accepting. */
export function outcomeOf(review: Review, chosen: ReadonlySet<string>): Outcome {
  const { base, units, proposals } = review;
  const { project } = applyUnits(base, units, chosen, review.newId);
  const compiled = compile(project);
  const old = new Set(
    compile(base).problems.map(({ id, itemId, message }) => `${id} ${itemId} ${message}`),
  );
  const shown = new Set(
    proposals
      .filter(({ key }) => chosen.has(key))
      .flatMap(({ risks }) => risks.map(({ id }) => id)),
  );
  return {
    project,
    compiled,
    problems: compiled.problems.filter(
      ({ id, itemId, message, level }) =>
        level !== 'info' && !old.has(`${id} ${itemId} ${message}`),
    ),
    hidden: risksOf(base, project).filter(({ id }) => !shown.has(id)),
  };
}
