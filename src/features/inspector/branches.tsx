import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { connectProblem, mainFlow } from '@/core/edit/flow';
import { branchLimits, exitName, exitsOf, isInLoop } from '@/core/model/graph';
import type { FlowEdge, FlowNode } from '@/core/model/project';
import {
  addBranch,
  changeExit,
  disconnect,
  removeBranch,
  setStrength,
  update,
  useOpenFlow,
  useProject,
  useShown,
} from '@/state/project';
import { connect } from '../canvas/commands';
import { describeItem, spokenName } from '../canvas/describe';
import { primary, secondary } from '../projects/ProjectDialogs';
import { IconButton } from '../shell/IconButton';
import { Choices, Field, Input, Lines, labelText, Select, Stack, Switch } from './fields';

type StepOf<T extends FlowNode['type']> = Extract<FlowNode, { type: T }>;

/** Where one way out of a step leads. The same as dragging its line on the canvas. */
export function LeadsTo({ edge, label }: { edge: FlowEdge; label: string }) {
  const project = useShown((shown) => shown);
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
  const step = useShown((project) => mainFlow(project).nodes.find((node) => node.id === edge.from));
  const isDecision = step?.type === 'decision';
  const name = exitName(edge) || 'without a name';
  return (
    <li>
      <fieldset
        aria-label={`${isDecision ? 'Branch' : 'Choice'} ${name}`}
        className="grid gap-2 rounded-control p-3 outline outline-line"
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
  const flow = useShown(mainFlow);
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

type Strength = StepOf<'gate'>['strength'];

/** An approval. Says honestly how strong it is, and offers what a Strict gate needs. */
export function GateForm({ step }: { step: StepOf<'gate'> }) {
  const flow = useShown(mainFlow);
  const [offer, setOffer] = useState(false);
  const at = { list: 'steps' as const, id: step.id };
  const isGuided = useProject((s) => mainFlow(s.project).mode === 'guided');
  const inSubflow = useOpenFlow((s) => s.flowId !== null);
  const choose = (strength: Strength) => {
    if (strength === 'strict' && (inSubflow || !isGuided)) return setOffer(true);
    setOffer(false);
    setStrength(step.id, strength);
  };
  return (
    <Stack>
      <Field
        at={at}
        field="title"
        label="Title"
        required
        help="Say what is approved, such as Approve plan."
      />
      <Lines
        label="Checklist, one item per line"
        items={step.checklist}
        onSave={(checklist) => update(at, { checklist } as Partial<FlowNode>)}
        placeholder="The list of files looks right"
        help="What you check before you approve."
      />
      <Choices
        label="Strength"
        value={step.strength}
        onChange={choose}
        options={[
          {
            value: 'ask',
            label: 'Ask',
            about: 'Copilot is told to stop and wait for you. Nothing enforces it.',
          },
          {
            value: 'strict',
            label: 'Strict',
            about:
              'Agents before the gate cannot change anything, and only you can start the agents after it. Guided workflows only.',
          },
        ]}
      />
      {offer && inSubflow && (
        <p role="alert" className="rounded-control bg-raised p-3">
          A sub-flow cannot contain a Strict gate. Put the gate in the main workflow, before or
          after this sub-flow.
        </p>
      )}
      {offer && !inSubflow && !isGuided && (
        <section role="alert" className="grid gap-2 rounded-control bg-raised p-3">
          <p>
            A Strict gate works only in a <strong>Guided</strong> workflow, where you start each
            agent yourself. Switch this workflow to Guided?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className={primary}
              onClick={() => setStrength(step.id, 'strict', true)}
            >
              Switch to Guided
            </button>
            <button type="button" className={secondary} onClick={() => setOffer(false)}>
              Keep Ask
            </button>
          </div>
        </section>
      )}
      {step.strength === 'strict' && isGuided && (
        <p className="text-note text-muted">
          Agents before this gate cannot have <code>edit</code>, <code>execute</code>,{' '}
          <code>agent</code> or MCP tools. Export checks this.
        </p>
      )}
      {exitsOf(flow, step.id).map((edge) => (
        <LeadsTo
          key={edge.id}
          edge={edge}
          label={edge.kind === 'approved' ? 'When approved, go to' : 'When rejected, go to'}
        />
      ))}
    </Stack>
  );
}
