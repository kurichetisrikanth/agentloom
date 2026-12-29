import { ArrowLeft, ArrowRight, RotateCcw, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { CopyButton } from '@/components/CopyButton';
import { explainFor } from '@/core/compile/compile';
import { oneLine } from '@/core/compile/markdown';
import type { Exit, Step } from '@/core/compile/plan';
import { targetName } from '@/core/overview/overview';
import type { RunStep, Stop } from '@/core/targets/target';
import { choicesIn, routeTo, timesTaken, type Walk } from '@/core/walk/walk';
import { useCompiled } from '@/state/compiled';
import { useProject } from '@/state/project';
import {
  leaveWalk,
  startWalk,
  takeWay,
  useWalk,
  useWalkView,
  walkBack,
  walkTo,
  walkView,
} from '@/state/walk';
import { linkButton } from '../inspector/fields';
import { hueOf, items } from '../items';
import { primary, secondary } from '../projects/ProjectDialogs';
import { IconButton } from '../shell/IconButton';

export function openWalk() {
  if (!startWalk()) toast('Add a step to the workflow first.');
}

/** What a way out of a step is called on its button. */
function wayName(step: Step, exit: Exit) {
  if (step.type !== 'gate') return exit.name || 'No name';
  return exit.kind === 'approved' ? 'Approve' : 'Reject';
}

const key =
  'grid size-5.5 shrink-0 place-items-center rounded-md border border-line font-mono text-caption text-muted';

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-label text-muted">{title}</dt>
      <dd className="mt-0.5 grid gap-1.5">{children}</dd>
    </div>
  );
}

function ToDo({ select, send, note }: Pick<RunStep, 'select' | 'send' | 'note'>) {
  if (!select && !send && !note) return null;
  return (
    <Part title="What you do">
      {select && (
        <p>
          Select <strong>{select}</strong>
          {send && ' and send:'}
        </p>
      )}
      {send && (
        <div className="flex items-start gap-2 rounded-control bg-raised py-1.5 pr-1.5 pl-3">
          <p className="mr-auto py-0.5 font-mono text-note break-words whitespace-pre-wrap">
            {send}
          </p>
          <CopyButton small label="Copy the message" text={send} />
        </div>
      )}
      {note && <p>{note}</p>}
    </Part>
  );
}

function About({ stop }: { stop: Stop }) {
  const { active, tools, task, checklist, strength, expect } = stop;
  return (
    <dl className="grid gap-3.5">
      <Part title="Active agent">
        <p className="font-semibold">{active}</p>
        <ul aria-label="Tools" className="flex flex-wrap gap-1">
          {tools?.map((tool) => (
            <li
              key={tool}
              className="rounded-pill bg-raised px-2.5 py-0.5 font-mono text-caption break-all"
            >
              {tool}
            </li>
          ))}
          {!tools && <li>It has the tools that are turned on there</li>}
          {tools?.length === 0 && <li className="text-muted">No tools</li>}
        </ul>
      </Part>
      <ToDo {...stop} />
      {task && (
        <Part title="What it is told">
          <p className="max-h-32 overflow-y-auto break-words whitespace-pre-wrap">{task}</p>
        </Part>
      )}
      {checklist && (
        <Part title="Check before you approve">
          <ul className="grid list-disc gap-1 pl-5">
            {checklist.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </Part>
      )}
      {strength && (
        <Part title="How strong this approval is">
          <p>{strength}</p>
        </Part>
      )}
      {expect && (
        <Part title="You should get">
          <p>{expect}</p>
        </Part>
      )}
    </dl>
  );
}

const questions: Partial<Record<Step['type'], string>> = {
  gate: 'What do you decide?',
  ask: 'What do you answer?',
  decision: 'The agent decides at work. Which way do you want to see?',
};

function Ways({ walk, step }: { walk: Walk; step: Step }) {
  const question = questions[step.type];
  const [only] = step.exits;
  if (!question) {
    return only ? (
      <button
        type="button"
        className={`${primary} flex w-full items-center justify-center gap-2`}
        onClick={() => takeWay(0)}
      >
        <span className="truncate">Continue to {targetName(only.to)}</span>
        <ArrowRight size={16} aria-hidden className="shrink-0" />
      </button>
    ) : (
      <p>This step does not lead anywhere yet.</p>
    );
  }
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 font-semibold">{question}</legend>
      {step.exits.map((exit, i) => {
        const used = timesTaken(walk, step, i);
        return (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: ways out have no other name of their own
            key={i}
            type="button"
            className="flex items-start gap-2.5 rounded-control bg-raised px-3 py-2 text-left hover:outline-2 hover:outline-accent"
            onClick={() => takeWay(i)}
          >
            <kbd aria-hidden className={key}>
              {(i + 1) % 10}
            </kbd>
            <span className="min-w-0">
              <span className="block font-semibold break-words">{wayName(step, exit)}</span>
              {exit.condition && <span className="block">{oneLine(exit.condition)}</span>}
              <span className="block text-label text-muted">
                Leads to {targetName(exit.to)}
                {exit.limit && `, used ${used} of ${exit.limit} times`}
              </span>
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}

function Kind({ step }: { step: Step }) {
  const { icon: Icon, label } = items[step.type];
  return (
    <p className="flex items-center gap-1.5 text-label font-medium">
      <Icon size={15} aria-hidden style={{ color: hueOf(step.type) }} />
      {step.number}. {label}
      {step.part && <span className="truncate text-muted">in {step.part.name}</span>}
    </p>
  );
}

/** Branches that were not taken since the walkthrough was opened, each with a short way there. */
function NotTried() {
  const view = useWalkView();
  const seen = useWalk((s) => s.seen);
  if (!view) return null;
  const all = choicesIn(view.plan);
  if (all.length === 0) return null;
  const left = all.filter(({ id }) => !seen.includes(id));
  if (left.length === 0) return <p className="text-muted">You have tried every branch.</p>;
  return (
    <details open={view.walk?.place.type === 'end'}>
      <summary>
        {left.length} of {all.length} branches not tried yet
      </summary>
      <ul className="mt-1.5 grid gap-1">
        {left.map((choice) => (
          <li key={choice.id}>
            <button
              type="button"
              className={`${linkButton} text-left break-words`}
              onClick={() => walkTo(routeTo(view.plan, choice))}
            >
              {oneLine(choice.step.title)}: {wayName(choice.step, choice.exit)}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Content() {
  const project = useProject((s) => s.project);
  const view = useWalkView();
  const title = useRef<HTMLHeadingElement>(null);
  const ways = useWalk((s) => s.ways);
  // The new step is read out, and the next Tab goes to what can be done there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: every move starts at the title again
  useEffect(() => title.current?.focus({ preventScroll: false }), [ways]);
  if (!view) return null;
  const { plan, walk } = view;
  const explain = explainFor(project);
  const heading = (text: string) => (
    <h3 ref={title} tabIndex={-1} className="text-heading font-semibold break-words outline-none">
      {text}
    </h3>
  );
  if (!walk) {
    const { title: name, ...work } = explain.start(plan);
    return (
      <>
        {heading(name)}
        <p>{explain.how(plan)}</p>
        <dl>
          <ToDo {...work} />
        </dl>
        <button
          type="button"
          className={`${primary} flex w-full items-center justify-center gap-2`}
          onClick={() => takeWay(0)}
        >
          <span className="truncate">Continue to {targetName(plan.steps[0] ?? null)}</span>
          <ArrowRight size={16} aria-hidden className="shrink-0" />
        </button>
      </>
    );
  }
  const { place } = walk;
  switch (place.type) {
    case 'step': {
      const { step } = place.stand;
      const stop = explain.stop(project, plan, place.stand);
      const strength = step.type === 'gate' && explain.approval(plan, step).strength;
      return (
        <>
          <div className="grid gap-1">
            <Kind step={step} />
            {heading(oneLine(step.title))}
          </div>
          <About stop={strength ? { ...stop, strength } : stop} />
          <Ways walk={walk} step={step} />
        </>
      );
    }
    case 'end':
      return (
        <>
          {heading('End')}
          <p>{explain.end(plan, walk.agent)}</p>
        </>
      );
    case 'limit': {
      const { from, exit } = place;
      return (
        <>
          {heading('The limit is reached')}
          <p>
            “{wayName(from, exit)}” at {targetName(from)} was already used {exit.limit}{' '}
            {exit.limit === 1 ? 'time' : 'times'}. The agent now stops and asks you{' '}
            {from.type === 'gate' ? 'to rewrite the request' : 'how to continue'}.
          </p>
        </>
      );
    }
    case 'open':
      return (
        <>
          {heading('Not connected yet')}
          <p>This way does not lead anywhere. Connect it on the canvas before you export.</p>
        </>
      );
  }
}

/** Plays the workflow one step at a time. Nothing runs, and nothing in the project changes. */
export function Walkthrough() {
  const ways = useWalk((s) => s.ways);
  const errors = useCompiled().problems.filter(({ level }) => level === 'error').length;
  return (
    <aside
      aria-label="Walkthrough"
      className="floating panel-in absolute top-(--top) right-4 z-10 flex max-h-[calc(100%-var(--top)-16px)] w-[372px] max-w-[calc(100%-32px)] origin-top-right flex-col"
    >
      <header className="flex items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="font-semibold">Walkthrough</h2>
        <p className="mr-auto rounded-pill border border-line px-2.5 py-0.5 text-label">
          Preview. No agent runs
        </p>
        <IconButton label="Leave walkthrough" icon={X} onClick={leaveWalk} />
      </header>
      <div className="grid gap-4 overflow-y-auto px-4 pt-1 pb-4">
        {errors > 0 && (
          <p className="rounded-control bg-raised px-3 py-2">
            This workflow still has {errors} problem{errors === 1 ? '' : 's'}, so parts may be
            missing here.
          </p>
        )}
        <Content />
      </div>
      <footer className="grid gap-3 border-t border-line px-4 py-3">
        <NotTried />
        <div className="flex gap-2">
          <button
            type="button"
            className={`${secondary} disabled:opacity-45`}
            disabled={!ways}
            onClick={walkBack}
          >
            <ArrowLeft size={15} aria-hidden /> Back
          </button>
          <button
            type="button"
            className={`${secondary} disabled:opacity-45`}
            disabled={!ways}
            onClick={() => walkTo(null)}
          >
            <RotateCcw size={15} aria-hidden /> Start again
          </button>
        </div>
      </footer>
    </aside>
  );
}

/** Keys while the walkthrough is open. Everything that would change the project does nothing. */
export function walkKey(event: KeyboardEvent): (() => void) | undefined {
  if (event.key === 'ArrowLeft') return walkBack;
  const view = walkView();
  const isForward = event.key === 'ArrowRight';
  if (!view) return;
  if (!view.walk) return isForward ? () => takeWay(0) : undefined;
  const { place } = view.walk;
  if (place.type !== 'step') return;
  const { step } = place.stand;
  // A choice is never made by going on.
  if (!questions[step.type]) return isForward && step.exits[0] ? () => takeWay(0) : undefined;
  const index = /^\d$/.test(event.key) ? (Number(event.key) + 9) % 10 : -1;
  return step.exits[index] ? () => takeWay(index) : undefined;
}
