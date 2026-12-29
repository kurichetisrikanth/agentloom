import { BookmarkPlus, Pencil, Search, Trash2 } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { useState } from 'react';
import { itemOf, type LibraryKind } from '@/core/edit/items';
import type { Project } from '@/core/model/project';
import { deleteItem, useProject } from '@/state/project';
import { startDrag } from '../canvas/CanvasNode';
import { addItem, openItem, undoable } from '../canvas/commands';
import { focusInspector } from '../inspector/focus';
import { hueOf, items, listFor, subflowsOf } from '../items';
import { IconButton } from '../shell/IconButton';
import { Panel } from '../shell/Panel';
import { saveToShelf } from './commands';
import { MyLibrary } from './MyLibrary';

type Kind = LibraryKind | 'subflow';
type Entry = { kind: Kind; id: string; title: string; use: string };

const agents = (n: number) => `${n} agent${n === 1 ? '' : 's'}`;

function entriesOf(project: Project): Entry[] {
  const steps = project.flows.flatMap((flow) => flow.nodes);
  const users = (id: string) =>
    project.agents.filter(
      (a) =>
        a.instructionIds.includes(id) ||
        a.skillIds.includes(id) ||
        a.mcp.some((entry) => entry.serverId === id),
    ).length;
  const inSteps = (id: string) => steps.filter((node) => itemOf(node) === id).length;
  const use = (id: string, extra?: string) => {
    const uses = [
      extra,
      users(id) > 0 && `On ${agents(users(id))}`,
      inSteps(id) > 0 && `In ${inSteps(id)} step${inSteps(id) === 1 ? '' : 's'}`,
    ].filter(Boolean);
    return uses.join(', ') || 'Not used';
  };
  const scopes = { attached: undefined, repository: 'Whole project', files: 'Matching files' };
  return [
    ...project.agents.map(({ id, name }) => ({
      kind: 'agent' as const,
      id,
      title: name,
      use: use(id),
    })),
    ...project.instructions.map(({ id, title, scope }) => ({
      kind: 'instruction' as const,
      id,
      title,
      use: use(id, scopes[scope.type]),
    })),
    ...project.skills.map(({ id, title, kind, existing }) => ({
      kind,
      id,
      title,
      use: use(id, existing ? 'At work' : undefined),
    })),
    ...project.mcpServers.map(({ id, name }) => ({
      kind: 'mcp' as const,
      id,
      title: name,
      use: use(id),
    })),
    ...subflowsOf(project).map(({ id, name }) => ({
      kind: 'subflow' as const,
      id,
      title: name,
      use: use(id),
    })),
  ];
}

export const headings: [Kind, string][] = [
  ['agent', 'Agents'],
  ['instruction', 'Instructions'],
  ['prompt', 'Prompts'],
  ['skill', 'Skills'],
  ['mcp', 'MCP servers'],
  ['subflow', 'Sub-flows'],
];

function Row({ kind, id, title, use }: Entry) {
  const Icon = items[kind].icon;
  return (
    <li className="group relative">
      <button
        type="button"
        draggable
        title="Drag it to the canvas, or press to add it"
        className="flex w-full cursor-grab items-center gap-2.5 rounded-control py-1.5 pr-2 pl-2 group-focus-within:pr-28 group-hover:pr-28 text-left hover:bg-raised"
        onDragStart={(event) => startDrag(event, { kind, id }, title)}
        onClick={() => addItem({ kind, id })}
      >
        <Icon size={17} aria-hidden className="shrink-0" style={{ color: hueOf(kind) }} />
        <span className="min-w-0">
          <span className="block truncate font-medium">{title}</span>
          <span className="block truncate text-note text-muted">{use}</span>
        </span>
      </button>
      <IconButton
        label={`Save ${title} to my library`}
        icon={BookmarkPlus}
        className="absolute top-1.5 right-17 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={() => saveToShelf(kind, id, title)}
      />
      <IconButton
        label={`Edit ${title}`}
        icon={Pencil}
        className="absolute top-1.5 right-9 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={() => {
          openItem({ list: listFor[kind], id });
          focusInspector();
        }}
      />
      <IconButton
        label={`Delete ${title}`}
        icon={Trash2}
        className="absolute top-1.5 right-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={() => {
          deleteItem(id);
          undoable(`${title} deleted from the project`);
        }}
      />
    </li>
  );
}

const tab =
  'flex-1 rounded-pill py-1 text-muted hover:text-text data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text';

export function Library() {
  const project = useProject((s) => s.project);
  const [search, setSearch] = useState('');
  const all = entriesOf(project);
  const found = all.filter(({ title }) =>
    title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <Panel name="library" title="Library">
      <Tabs.Root defaultValue="project">
        <Tabs.List aria-label="Library" className="mb-3 flex rounded-pill bg-raised p-[3px]">
          <Tabs.Trigger value="project" className={tab}>
            This project
          </Tabs.Trigger>
          <Tabs.Trigger value="mine" className={tab}>
            My library
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="project" tabIndex={-1}>
          <label className="flex h-9 items-center gap-2 rounded-control bg-raised px-3 text-muted focus-within:outline-2 focus-within:outline-accent">
            <Search size={15} aria-hidden />
            <input
              type="search"
              aria-label="Search library"
              placeholder="Search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full bg-transparent text-text outline-none placeholder:text-muted"
            />
          </label>
          {found.length === 0 && (
            <p className="mt-4 text-muted">
              {all.length === 0
                ? 'Nothing here yet. Agents, instructions and skills you create will be listed here to reuse.'
                : 'Nothing matches. Try another word.'}
            </p>
          )}
          {headings.map(([kind, heading]) => {
            const entries = found.filter((entry) => entry.kind === kind);
            if (entries.length === 0) return null;
            return (
              <section key={kind} className="mt-4">
                <h3 className="px-2 pb-1 text-label text-muted">{heading}</h3>
                <ul>
                  {entries.map((entry) => (
                    <Row key={entry.id} {...entry} />
                  ))}
                </ul>
              </section>
            );
          })}
        </Tabs.Content>
        <Tabs.Content value="mine" tabIndex={-1}>
          <MyLibrary />
        </Tabs.Content>
      </Tabs.Root>
    </Panel>
  );
}
