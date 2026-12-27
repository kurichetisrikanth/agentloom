import { Plus, X } from 'lucide-react';
import { connectProblem, mainFlow } from '@/core/edit/flow';
import { branchLimits, exitName, exitsOf, isInLoop } from '@/core/model/graph';
import type { FlowEdge, FlowNode } from '@/core/model/project';
import { addBranch, changeExit, disconnect, removeBranch, useProject } from '@/state/project';
import { connect } from '../canvas/commands';
import { describeItem, spokenName } from '../canvas/describe';
import { secondary } from '../projects/ProjectDialogs';
import { IconButton } from '../shell/IconButton';
import { Field, Input, labelText, Select, Stack, Switch } from './fields';

type StepOf<T extends FlowNode['type']> = Extract<FlowNode, { type: T }>;

/** Where one way out of a step leads. The same as dragging its line on the canvas. */
export function LeadsTo({ edge, label }: { edge: FlowEdge; label: string }) {
  const project = useProject((s) => s.project);
  const { nodes, edges } = mainFlow(project);
  const options = nodes.flatMap((node): [string, string][] => {
    const item = describeItem(project, node.id);
    const allowed = node.id === edge.to || !connectProblem(project, edge.from, node.id, edge.id);
    return item && allowed ? [[node.id, spokenName({ ...item, attached: [] })]] : [];
  });
  return (
    <>
      <Select
        label={label}
        value={edge.to ?? ''}
        options={[['', 'Nowhere yet'], ...options]}
        onChange={(to) => (to ? connect(edge.from, to, edge.id) : disconnect(edge.id))}
        help={edge.to ? null : 'Needed before you can export.'}
      />
      {isInLoop(edges, edge) && edge.maxAttempts !== undefined && (
        <Input
          label="Attempts allowed"
          value={String(edge.maxAttempts)}
          onSave={(text) => changeExit(edge.id, { maxAttempts: Number(text) })}
          check={(text) => (/^([1-9]|1\d|20)$/.test(text.trim()) ? null : 'Write 1 to 20.')}
          help="This goes back to an earlier step. After this many times, the workflow stops and asks you."
        />
      )}
    </>
  );
}

function BranchFields({ edge, canRemove }: { edge: FlowEdge; canRemove: boolean }) {
  const step = useProject((s) => mainFlow(s.project).nodes.find((node) => node.id === edge.from));
  const isDecision = step?.type === 'decision';
  const name = exitName(edge) || 'without a name';
  return (
    <li>
      <fieldset
        aria-label={`${isDecision ? 'Branch' : 'Choice'} ${name}`}
        className="grid gap-2 rounded-xl p-3 outline outline-line"
      >
        <Input
          label="Name"
          value={edge.label ?? ''}
          onSave={(label) => changeExit(edge.id, { label })}
          needed={!edge.otherwise}
          action={
            canRemove ? (
              <IconButton
                label={`Remove ${name}`}
                icon={X}
                className="size-7"
                onClick={() => removeBranch(edge.id)}
              />
            ) : null
          }
        />
        {isDecision && !edge.otherwise && (
          <Input
            label="Condition"
            value={edge.condition ?? ''}
            onSave={(condition) => changeExit(edge.id, { condition })}
            placeholder="every test passes"
            help="When to take this branch, in plain language."
          />
        )}
        <LeadsTo edge={edge} label="Leads to" />
        {isDecision && (
          <Switch
            label="Use when nothing else fits"
            checked={!!edge.otherwise}
            onChange={(otherwise) => changeExit(edge.id, { otherwise })}
          />
        )}
      </fieldset>
    </li>
  );
}

/** A decision, which Copilot answers, or a question, which the user answers. */
export function ChoiceForm({ step }: { step: StepOf<'decision' | 'ask'> }) {
  const flow = useProject((s) => mainFlow(s.project));
  const exits = exitsOf(flow, step.id);
  const [least, most] = branchLimits[step.type];
  const isDecision = step.type === 'decision';
  return (
    <Stack>
      <Field
        at={{ list: 'steps', id: step.id }}
        field="question"
        label="Question"
        required
        help={
          isDecision
            ? 'Copilot answers it from the results so far, and says why.'
            : 'Copilot asks you, and waits for your answer.'
        }
      />
      <section>
        <h3 className={labelText}>{isDecision ? 'Branches' : 'Choices'}</h3>
        <ul className="mt-1 grid gap-2">
          {exits.map((edge) => (
            <BranchFields key={edge.id} edge={edge} canRemove={exits.length > least} />
          ))}
        </ul>
        {exits.length < most && (
          <button
            type="button"
            className={`${secondary} mt-2 flex items-center gap-1.5`}
            onClick={() => addBranch(step.id)}
          >
            <Plus size={15} aria-hidden /> {isDecision ? 'Add a branch' : 'Add a choice'}
          </button>
        )}
      </section>
    </Stack>
  );
}
