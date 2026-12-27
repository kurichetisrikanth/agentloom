import type { BuiltInTool, Project } from '../model/project.ts';
import type { Change, NumberedChange } from './changes.ts';

/** Tools that can change something, or start an agent that can. */
export const riskyTools: readonly BuiltInTool[] = ['edit', 'execute', 'agent'];

/** One change the user can accept or leave out. */
export type Unit = { key: string; change: Change };

export type RefKind = 'agent' | 'instruction' | 'skill' | 'server' | 'step';
export type Ref = { kind: RefKind; id: string };

/** The item or step that a change creates. */
export function madeBy(change: Change): Ref | null {
  if (change.do !== 'add') return null;
  return { kind: change.type === 'command' ? 'skill' : change.type, id: change.id };
}

/** Everything a change cannot do without. Where a new branch leads to is not part of it. */
export function refsOf(change: Change): Ref[] {
  const refs: Ref[] = [];
  const add = (kind: RefKind, id: string | undefined) => id && refs.push({ kind, id });
  switch (change.do) {
    case 'add':
      if (change.type === 'agent') {
        for (const id of change.instructions) add('instruction', id);
        for (const id of change.skills) add('skill', id);
      }
      if (change.type === 'step') {
        add('step', change.after);
        if (change.kind === 'agent') add('agent', change.agent);
        if (change.kind === 'skill') add('skill', change.skill);
        if (change.kind === 'mcp') add('server', change.server);
      }
      break;
    case 'attach':
      add('agent', change.agent);
      if (change.type !== 'tool') add(change.type, change.id);
      break;
    case 'connect':
      add('step', change.from);
      add('step', change.to);
      break;
    case 'remove':
      add(change.type === 'branch' ? 'step' : change.type, change.id);
      if ('from' in change) add('agent', change.from);
      break;
    case 'update':
      if (change.type === 'workflow') break;
      add(change.type, change.id);
      if (change.type === 'step') add('agent', change.set.agent);
  }
  return refs;
}

/**
 * Splits an answer into changes that can be accepted one by one. A tool that can change something
 * always becomes a change of its own, so an agent can be accepted without it.
 */
export function unitsOf(project: Project, changes: NumberedChange[]): Unit[] {
  return changes.flatMap(({ number, change }): Unit[] => {
    const key = `${number}`;
    const giving = (agent: string, tools: BuiltInTool[]) =>
      tools.map((tool) => ({
        key: `${key}.${tool}`,
        change: { do: 'attach' as const, type: 'tool' as const, agent, id: tool },
      }));
    if (change.do === 'add' && change.type === 'agent') {
      const risky = riskyTools.filter((tool) => change.tools.includes(tool));
      const tools = change.tools.filter((tool) => !risky.includes(tool));
      return [{ key, change: { ...change, tools } }, ...giving(change.id, risky)];
    }
    if (change.do === 'update' && change.type === 'agent' && change.set.tools) {
      const wanted = change.set.tools;
      const id = find(project, { kind: 'agent', id: change.id });
      const has = project.agents.find((agent) => agent.id === id)?.tools ?? [];
      const risky = riskyTools.filter((tool) => wanted.includes(tool) && !has.includes(tool));
      const tools = wanted.filter((tool) => !risky.includes(tool));
      return [
        { key, change: { ...change, set: { ...change.set, tools } } },
        ...giving(change.id, risky),
      ];
    }
    return [{ key, change }];
  });
}

/** For each change, the keys of the changes that create what it uses. */
export function needsOf(project: Project, units: Unit[]): Map<string, string[]> {
  const makers = new Map<string, string>();
  for (const { key, change } of units) {
    const made = madeBy(change);
    if (made) makers.set(`${made.kind} ${made.id}`, key);
  }
  return new Map(
    units.map(({ key, change }) => [
      key,
      [
        ...new Set(
          refsOf(change).flatMap((ref) => {
            const maker = makers.get(`${ref.kind} ${ref.id}`);
            return maker && maker !== key && !find(project, ref) ? [maker] : [];
          }),
        ),
      ],
    ]),
  );
}

/** A change and everything it needs, directly or not. */
export function withNeeds(needs: Map<string, string[]>, key: string): Set<string> {
  const found = new Set([key]);
  for (const item of found) for (const need of needs.get(item) ?? []) found.add(need);
  return found;
}

/**
 * The ID of something that is in the project. Steps are those of the first workflow. An AI often
 * writes a name instead of an ID, which is fine as long as only one item has it.
 */
export function find(project: Project, { kind, id }: Ref): string | null {
  const same = (name: string) => name.trim().toLowerCase() === id.trim().toLowerCase();
  const named = {
    agent: () => project.agents.map((item) => ({ id: item.id, names: [item.name, item.slug] })),
    instruction: () =>
      project.instructions.map((item) => ({ id: item.id, names: [item.title, item.slug] })),
    skill: () => project.skills.map((item) => ({ id: item.id, names: [item.title, item.slug] })),
    server: () => project.mcpServers.map((item) => ({ id: item.id, names: [item.name] })),
    step: () =>
      (project.flows[0]?.nodes ?? []).map((node) => ({
        id: node.id,
        names: [
          node.type === 'agent'
            ? (project.agents.find((item) => item.id === node.agentId)?.name ?? '')
            : node.type === 'decision' || node.type === 'ask'
              ? node.question
              : node.type === 'gate' || node.type === 'prompt'
                ? node.title
                : node.type,
        ],
      })),
  }[kind]();
  if (named.some((item) => item.id === id)) return id;
  const matches = named.filter(({ names }) => names.some(same));
  return matches.length === 1 ? (matches[0]?.id ?? null) : null;
}
