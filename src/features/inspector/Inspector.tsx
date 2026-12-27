import { X } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';
import { useCanvas } from '@/state/canvas';
import { detach, endTyping, rename, useProject } from '@/state/project';
import { type Described, describeItem, labelOf } from '../canvas/describe';
import { hueOf, items } from '../items';
import { IconButton } from '../shell/IconButton';
import { Panel } from '../shell/Panel';

const canRename = (kind: Described['kind']) =>
  ['agent', 'instruction', 'prompt', 'skill'].includes(kind);

function NameField({ id, name }: { id: string; name: string }) {
  // Holds the text while it is empty, because a name in the project never is.
  const [empty, setEmpty] = useState(false);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.blur();
      const selected = document.querySelector<HTMLElement>('.react-flow__node.selected');
      selected?.focus({ preventScroll: true });
    }
  };
  return (
    <label className="mt-3 block">
      <span className="text-[13px] text-muted">Name</span>
      <input
        id="item-name"
        value={empty ? '' : name}
        placeholder={name}
        maxLength={80}
        className="mt-1 h-9 w-full rounded-xl bg-raised px-3 outline-none focus:outline-2 focus:outline-accent"
        onFocus={(event) => event.currentTarget.select()}
        onChange={({ target }) => {
          setEmpty(!target.value.trim());
          rename(id, target.value);
        }}
        onBlur={() => {
          setEmpty(false);
          endTyping();
        }}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}

export function Inspector() {
  const project = useProject((s) => s.project);
  const nodes = useCanvas((s) => s.nodes);
  const id = nodes.length === 1 ? nodes[0] : undefined;
  const item = id ? describeItem(project, id) : null;
  if (!id || !item) {
    return (
      <Panel name="inspector" title="Inspector">
        <p className="text-muted">
          {nodes.length > 1
            ? `${nodes.length} items selected.`
            : 'Select something to see it here.'}
        </p>
      </Panel>
    );
  }
  const { kind, title, itemId, attached } = item;
  const info = kind === 'start' || kind === 'end' ? null : items[kind];
  const users = project.agents.filter(
    (agent) => itemId && [...agent.instructionIds, ...agent.skillIds].includes(itemId),
  );
  return (
    <Panel name="inspector" title={labelOf(kind)}>
      <p className="text-muted">
        {info?.about ??
          (kind === 'start' ? 'The workflow begins here.' : 'The workflow ends here.')}
      </p>
      {canRename(kind) && <NameField key={itemId ?? id} id={itemId ?? id} name={title} />}
      {kind === 'agent' && (
        <section className="mt-4">
          <h3 className="text-[13px] text-muted">Attached</h3>
          {attached.length === 0 && <p className="mt-1">Nothing yet. Press A to attach an item.</p>}
          <ul className="mt-1 grid gap-1">
            {attached.map((entry) => {
              const Icon = items[entry.kind].icon;
              return (
                <li
                  key={entry.id}
                  className="flex h-9 items-center gap-2 rounded-xl bg-raised pr-0.5 pl-3"
                >
                  <Icon size={15} aria-hidden style={{ color: hueOf(entry.kind) }} />
                  <span className="mr-auto truncate">{entry.label}</span>
                  {entry.kind !== 'mcp' && (
                    <IconButton
                      label={`Detach ${entry.label}`}
                      icon={X}
                      onClick={() => detach(itemId ?? '', entry.id)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {users.length > 0 && (
        <p className="mt-4 text-muted">
          Attached to {users.map((agent) => agent.name).join(', ')}.
        </p>
      )}
    </Panel>
  );
}
