import { Group, Workflow } from 'lucide-react';
import { mainFlow } from '@/core/edit/flow';
import { membersOf } from '@/core/edit/groups';
import type { Flow } from '@/core/model/project';
import { changeGroup, renameGroup, useOpenFlow, useProject, useShown } from '@/state/project';
import { openSubflow, ungroupSelection } from '../canvas/commands';
import { describeItem } from '../canvas/describe';
import { secondary } from '../projects/ProjectDialogs';
import { Field, Input, labelText, Stack, Switch } from './fields';

/** A sub-flow, from its step, its Start or the library. */
export function SubflowForm({ flow }: { flow: Flow }) {
  const at = { list: 'flows' as const, id: flow.id };
  const isOpen = useOpenFlow((s) => s.flowId === flow.id);
  const isGuided = useProject((s) => mainFlow(s.project).mode === 'guided');
  return (
    <Stack>
      <Field at={at} field="name" label="Name" required />
      <Field
        at={at}
        field="description"
        label="Description"
        rows={2}
        placeholder="Finds the cause of the bug."
        help={
          isGuided
            ? 'Only for you. A Guided workflow joins these steps to the rest.'
            : 'Written above its steps in the exported workflow.'
        }
      />
      {!isOpen && (
        <button
          type="button"
          className={`${secondary} flex items-center gap-1.5 justify-self-start`}
          onClick={() => openSubflow(flow.id)}
        >
          <Workflow size={15} aria-hidden /> Open its steps
        </button>
      )}
    </Stack>
  );
}

export function GroupForm({ group }: { group: Flow['groups'][number] }) {
  const project = useShown((shown) => shown);
  const steps = membersOf(mainFlow(project), group.id);
  return (
    <Stack>
      <Input
        label="Title"
        value={group.title}
        onSave={(title) => renameGroup(group.id, title)}
        required
        help="Groups only tidy the canvas. They change nothing in the exported files."
      />
      <Switch
        label="Collapse to one card"
        checked={group.collapsed}
        onChange={(collapsed) => changeGroup(group.id, { collapsed })}
      />
      <section>
        <h3 className={labelText}>Steps</h3>
        <ul className="mt-1 grid gap-1">
          {steps.map((step) => (
            <li key={step.id} className="truncate">
              {describeItem(project, step.id)?.title}
            </li>
          ))}
        </ul>
      </section>
      <button
        type="button"
        className={`${secondary} flex items-center gap-1.5 justify-self-start`}
        onClick={ungroupSelection}
      >
        <Group size={15} aria-hidden /> Ungroup
      </button>
    </Stack>
  );
}
