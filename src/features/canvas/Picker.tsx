import { Command } from 'cmdk';
import { Popover } from 'radix-ui';
import type { ReactNode } from 'react';
import { connectProblem, mainFlow, type XY } from '@/core/edit/flow';
import { attachProblem, nounOf, type Source, type StepSource } from '@/core/edit/items';
import { exitName, exitsOf } from '@/core/model/graph';
import type { Project } from '@/core/model/project';
import { openPicker, type Picker as PickerState, selectAndFocus, useCanvas } from '@/state/canvas';
import { addStep, shownProject, useShown } from '@/state/project';
import { hueOf, type ItemKind, isStepKind, itemKinds, items, subflowsOf } from '../items';
import { attachCard, attachWithNotice, connect, elementOf } from './commands';
import { describeItem, itemKindOf, labelOf } from './describe';
import { placeProblem } from './drop';

type Choice = { key: string; kind: ItemKind | null; text: string; run: () => void };
type Section = { heading: string; choices: Choice[] };

type Entry = { kind: Source['kind']; id: string; title: string };
const libraryOf = (project: Project): Entry[] => [
  ...project.agents.map(({ id, name }) => ({ kind: 'agent' as const, id, title: name })),
  ...project.instructions.map(({ id, title }) => ({ kind: 'instruction' as const, id, title })),
  ...project.skills.map(({ id, title, kind }) => ({ kind, id, title })),
  ...project.mcpServers.map(({ id, name }) => ({ kind: 'mcp' as const, id, title: name })),
];

function sectionsFor(picker: PickerState, project: Project): Section[] {
  switch (picker.type) {
    case 'step': {
      const { from, edgeId, place, groupId } = picker;
      const add = (source: StepSource) =>
        selectAndFocus(
          addStep(source, {
            ...(place && { at: place }),
            ...(from && { after: from }),
            ...(edgeId && { edgeId }),
            ...(groupId && { groupId }),
          }),
        );
      return [
        {
          heading: 'New step',
          choices: itemKinds
            .filter((kind) => isStepKind(kind) && !placeProblem(kind))
            .map((kind) => ({
              key: `new-${kind}`,
              kind,
              text: items[kind].label,
              run: () => isStepKind(kind) && add({ kind }),
            })),
        },
        {
          heading: 'From the library',
          choices: [
            ...libraryOf(project),
            ...subflowsOf(project).map(({ id, name }) => ({
              kind: 'subflow' as const,
              id,
              title: name,
            })),
          ].flatMap(({ kind, id, title }) =>
            kind === 'instruction' || placeProblem(kind)
              ? []
              : [{ key: id, kind, text: title, run: () => add({ kind, id }) }],
          ),
        },
      ];
    }
    case 'attach': {
      const { agentId } = picker;
      return [
        {
          heading: 'New',
          choices: (['instruction', 'prompt', 'skill', 'mcp'] as const).map((kind) => ({
            key: `new-${kind}`,
            kind,
            text: `New ${nounOf(kind)}`,
            run: () => attachWithNotice(agentId, { kind }),
          })),
        },
        {
          heading: 'From the library',
          choices: libraryOf(project)
            .filter((source) => !attachProblem(project, agentId, source))
            .map(({ kind, id, title }) => ({
              key: id,
              kind,
              text: title,
              run: () => attachWithNotice(agentId, { kind, id }),
            })),
        },
      ];
    }
    case 'agent': {
      const { instructionId } = picker;
      const source = { kind: 'instruction' as const, id: instructionId };
      return [
        {
          heading: 'Attach to',
          choices: project.agents
            .filter((agent) => !attachProblem(project, agent.id, source))
            .map((agent) => ({
              key: agent.id,
              kind: 'agent',
              text: agent.name,
              run: () => attachCard(instructionId, agent.id),
            })),
        },
      ];
    }
    case 'connect': {
      const { from } = picker;
      const flow = mainFlow(project);
      const exits = exitsOf(flow, from).filter((edge) => edge.kind !== 'next');
      // A step with branches offers every step once for each of them.
      const ways = exits.length > 0 ? exits : [undefined];
      return ways.map((exit) => ({
        heading: exit ? `${exitName(exit)}: connect to` : 'Connect to',
        choices: flow.nodes.flatMap((node) => {
          const item = describeItem(project, node.id);
          if (!item || connectProblem(project, from, node.id, exit?.id)) return [];
          const kind = itemKindOf(item.kind);
          const text = kind ? item.title : labelOf(item.kind);
          return [
            {
              key: `${exit?.id ?? ''} ${node.id}`,
              kind,
              text,
              run: () => connect(from, node.id, exit?.id),
            },
          ];
        }),
      }));
    }
  }
}

const nothing: Record<PickerState['type'], string> = {
  step: 'Nothing matches.',
  attach: 'Nothing matches.',
  agent: 'There is no agent to attach this to.',
  connect: 'There is no step this one can lead to.',
};
const titles: Record<PickerState['type'], string> = {
  step: 'Add a step',
  attach: 'Attach an item',
  agent: 'Choose an agent',
  connect: 'Choose the next step',
};

function List({ picker }: { picker: PickerState }) {
  const project = useShown((shown) => shown);
  const sections = sectionsFor(picker, project).filter(({ choices }) => choices.length > 0);
  const row = ({ key, kind, text, run }: Choice): ReactNode => {
    const Icon = kind && items[kind].icon;
    return (
      <Command.Item
        key={key}
        value={`${text} ${key}`}
        className="flex h-9 cursor-default items-center gap-2.5 rounded-control px-2.5 data-[selected=true]:bg-raised"
        onSelect={() => {
          openPicker(null);
          run();
        }}
      >
        {Icon && <Icon size={16} aria-hidden style={{ color: hueOf(kind) }} />}
        <span className="truncate">{text}</span>
      </Command.Item>
    );
  };
  return (
    <Command label={titles[picker.type]}>
      <Command.Input
        autoFocus
        placeholder={titles[picker.type]}
        className="h-11 w-full border-b border-line bg-transparent px-4 outline-none placeholder:text-muted"
      />
      <Command.List className="max-h-72 overflow-y-auto p-1.5">
        <Command.Empty className="p-3 text-muted">{nothing[picker.type]}</Command.Empty>
        {sections.map(({ heading, choices }) => (
          <Command.Group
            key={heading}
            heading={heading}
            className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-note [&_[cmdk-group-heading]]:text-muted"
          >
            {choices.map(row)}
          </Command.Group>
        ))}
      </Command.List>
    </Command>
  );
}

const anchorAt = ({ x, y }: XY) => ({
  current: { getBoundingClientRect: () => new DOMRect(x, y, 0, 0) },
});

/** A small searchable menu that opens where the work is. */
export function Picker() {
  const picker = useCanvas((s) => s.picker);
  if (!picker) return null;
  return (
    <Popover.Root open onOpenChange={(open) => !open && openPicker(null)}>
      <Popover.Anchor virtualRef={anchorAt(picker.at ?? { x: 400, y: 200 })} />
      <Popover.Portal>
        <Popover.Content
          align="start"
          collisionPadding={16}
          aria-label={titles[picker.type]}
          className="floating panel-in z-30 w-64 origin-top-left overflow-hidden"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // Back to the canvas, so the next key press acts on the selection.
            const id = useCanvas.getState().nodes[0];
            const known = id && describeItem(shownProject(), id);
            (known ? elementOf(id) : null)?.focus({ preventScroll: true });
          }}
        >
          <List picker={picker} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
