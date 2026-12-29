import { ArrowLeft, Minus, PencilLine, Plus, ShieldAlert, X } from 'lucide-react';
import { Dialog, Tabs } from 'radix-ui';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { CopyButton } from '@/components/CopyButton';
import { Difference } from '@/components/Difference';
import { correctionMessage } from '@/core/ai/message';
import {
  blockedBy,
  type Outcome,
  outcomeOf,
  type Proposal,
  type Review,
  safeKeys,
  toggle,
} from '@/core/ai/review';
import { compile } from '@/core/compile/compile';
import { list } from '@/core/compile/markdown';
import type { Project } from '@/core/model/project';
import { cn } from '@/lib/utils';
import { forgetAi, isReviewCurrent, leaveReview, setAi, useAi } from '@/state/ai';
import { select } from '@/state/canvas';
import * as store from '@/state/project';
import { useUi } from '@/state/ui';
import { fit, notify, undoable } from '../canvas/commands';
import { primary, secondary } from '../projects/ProjectDialogs';
import { IconButton } from '../shell/IconButton';
import { PreviewCanvas } from './PreviewCanvas';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const box = 'mt-0.5 size-4 shrink-0 accent-[var(--accent)]';
const verbs = {
  add: { icon: Plus, label: 'New' },
  change: { icon: PencilLine, label: 'Changed' },
  remove: { icon: Minus, label: 'Removed' },
};

function Section({
  title,
  about,
  children,
}: {
  title: string;
  about?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-2">
      <div>
        <h3 id={id} className="font-semibold">
          {title}
        </h3>
        {about && <p className="text-muted">{about}</p>}
      </div>
      {children}
    </section>
  );
}

const Texts = ({ items }: { items: string[] }) => (
  <ul className="grid gap-1.5">
    {[...new Set(items)].map((item) => (
      <li
        key={item}
        className="rounded-control bg-raised px-3.5 py-2 break-words whitespace-pre-wrap"
      >
        {item}
      </li>
    ))}
  </ul>
);

function Row({ item, review }: { item: Proposal; review: Review }) {
  const chosen = useAi((s) => s.chosen);
  const id = useId();
  const blockers = blockedBy(review, chosen, item.key);
  const isBlocked = blockers.length > 0 && !chosen.has(item.key);
  const { icon: Icon, label } = verbs[item.verb];
  return (
    <li className="grid gap-1.5 rounded-control px-3.5 py-2.5 outline outline-line">
      <label className={cn('flex items-start gap-2.5', isBlocked && 'text-muted')}>
        <input
          type="checkbox"
          className={box}
          checked={chosen.has(item.key)}
          disabled={isBlocked}
          aria-describedby={`${id}-about`}
          onChange={() => setAi({ chosen: toggle(review, chosen, item.key) })}
        />
        <span className="mr-auto min-w-0 font-medium break-words">{item.title}</span>
        <Icon size={15} aria-label={label} className="mt-0.5 shrink-0 text-muted" />
      </label>
      <div id={`${id}-about`} className="grid gap-1 pl-6.5 empty:hidden">
        {item.risks.map((risk) => (
          <p key={risk.id} className="flex gap-1.5 text-[var(--problem)]">
            <ShieldAlert size={15} aria-hidden className="mt-0.5 shrink-0" /> {risk.text}
          </p>
        ))}
        {isBlocked && (
          <p className="text-muted">First choose: {list(blockers.map(({ title }) => title))}</p>
        )}
      </div>
      {item.details.length > 0 && (
        <details className="pl-6.5">
          <summary className="cursor-default text-muted">Show the details</summary>
          <dl className="mt-1.5 grid gap-2">
            {item.details.map(({ label, before, after }) => (
              <div key={label}>
                <dt className="text-label text-muted">{label}</dt>
                <dd className="break-words whitespace-pre-wrap">
                  {before === undefined ? (
                    after
                  ) : (
                    <Difference before={before} after={after ?? ''} names={['Now', 'Then']} />
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </li>
  );
}

function Changes({ review, outcome }: { review: Review; outcome: Outcome }) {
  const answer = useAi((s) => s.answer);
  const chosen = useAi((s) => s.chosen);
  const { proposals, refused, idle } = review;
  const risky = proposals.filter(({ risks }) => risks.length > 0);
  const others = proposals.filter(({ risks }) => risks.length === 0);
  const safe = useMemo(() => safeKeys(review), [review]);
  const hasAll = safe.size > 0 && [...safe].every((key) => chosen.has(key));
  const unusable = [...(answer?.problems ?? []), ...refused];
  // What the user left out is not a mistake of the AI, so this looks at the whole answer.
  const wrong = useMemo(() => {
    const all = outcomeOf(review, new Set(review.proposals.map(({ key }) => key)));
    return all.problems.map(({ message }) => message);
  }, [review]);
  const corrections = [...unusable, ...wrong];
  return (
    <>
      {answer && answer.notes.length > 0 && (
        <Section title="What the AI says">
          <Texts items={answer.notes} />
        </Section>
      )}
      {unusable.length > 0 && (
        <Section title="Could not be used" about="The rest of the answer still can.">
          <Texts items={unusable} />
        </Section>
      )}
      {risky.length > 0 && (
        <Section
          title="Decide these yourself"
          about="They give an agent more power or weaken an approval. They are never accepted with the others."
        >
          <ul className="grid gap-2">
            {risky.map((item) => (
              <Row key={item.key} item={item} review={review} />
            ))}
          </ul>
        </Section>
      )}
      {others.length > 0 && (
        <Section title="Changes">
          <label className="flex items-center gap-2.5 px-3.5">
            <input
              type="checkbox"
              className={cn(box, 'mt-0')}
              checked={hasAll}
              disabled={safe.size === 0}
              onChange={() => {
                const kept = [...chosen].filter((key) => risky.some((item) => item.key === key));
                // Without the others, a risk may lose what it needs.
                const has = (key: string) => kept.includes(key);
                const alone = risky.filter(({ key, needs }) => has(key) && needs.every(has));
                setAi({
                  chosen: new Set(hasAll ? alone.map(({ key }) => key) : [...chosen, ...safe]),
                });
              }}
            />
            All of these
          </label>
          <ul className="grid gap-2">
            {others.map((item) => (
              <Row key={item.key} item={item} review={review} />
            ))}
          </ul>
        </Section>
      )}
      {proposals.length === 0 && (
        <p>
          {unusable.length > 0
            ? 'No change in this answer can be made.'
            : 'The AI suggests no changes.'}
        </p>
      )}
      {idle > 0 && (
        <p className="text-muted">
          {plural(idle, 'change')} left out, because it is like that already.
        </p>
      )}
      {answer && answer.ignored.length > 0 && (
        <p className="text-muted">
          Fields the app does not know were ignored: {answer.ignored.join('; ')}.
        </p>
      )}
      {outcome.problems.length > 0 && (
        <Section
          title="Problems this would add"
          about="You can accept anyway and fix them on the canvas."
        >
          <Texts items={outcome.problems.map(({ message }) => message)} />
        </Section>
      )}
      {corrections.length > 0 && (
        <div className="grid justify-items-start gap-2">
          <p className="text-muted">
            Or let the AI correct it: copy this into the same chat, then paste the new answer.
          </p>
          <CopyButton
            label="Copy a correction for the chat"
            text={correctionMessage(corrections)}
          />
        </div>
      )}
    </>
  );
}

function Files({ before, outcome }: { before: Project; outcome: Outcome }) {
  const files = useMemo(() => {
    const old = new Map(compile(before).preview.map(({ path, content }) => [path, content]));
    const now = new Map(outcome.compiled.preview.map(({ path, content }) => [path, content]));
    return [...new Set([...now.keys(), ...old.keys()])]
      .map((path) => ({ path, before: old.get(path), after: now.get(path) }))
      .filter((file) => file.before !== file.after);
  }, [before, outcome]);
  if (files.length === 0) return <p className="text-muted">No file would change.</p>;
  return (
    <ul className="grid gap-4">
      {files.map(({ path, before, after }) => (
        <li key={path}>
          <p className="flex gap-2">
            <span className="mr-auto min-w-0 font-mono text-label font-semibold break-all">
              {path}
            </span>
            <span className="shrink-0 text-muted">
              {before === undefined ? 'New' : after === undefined ? 'Removed' : 'Changed'}
            </span>
          </p>
          <Difference before={before ?? ''} after={after ?? ''} names={['Now', 'Then']} />
        </li>
      ))}
    </ul>
  );
}

const tab =
  'rounded-pill px-3.5 text-muted hover:text-text data-[state=active]:bg-raised data-[state=active]:font-semibold data-[state=active]:text-text';

/** Shows every change of an answer on a canvas and in the files, and takes only what is chosen. */
export function ReviewChanges() {
  const review = useAi((s) => s.review);
  const chosen = useAi((s) => s.chosen);
  const setDialog = useUi((s) => s.setDialog);
  const outcome = useMemo(() => review && outcomeOf(review, chosen), [review, chosen]);
  /** The risks the user has agreed to. Others that appear later need a new answer. */
  const [agreed, setAgreed] = useState('');
  if (!review || !outcome) return null;
  const { hidden } = outcome;
  const asked = hidden.map(({ id }) => id).join();
  const isAgreed = hidden.length === 0 || agreed === asked;

  const accept = () => {
    if (!isReviewCurrent()) return notify('The project has changed. Look at the changes again.');
    store.takeChanges(outcome.project);
    setDialog(null);
    forgetAi();
    select([]);
    undoable(`${plural(chosen.size, 'change')} made`);
    // The steps have a size only after they are drawn.
    setTimeout(fit, 150);
  };

  return (
    <div className="flex h-full flex-col min-[1000px]:flex-row">
      <div className="relative min-h-[34%] min-w-0 flex-1">
        <PreviewCanvas before={review.base} after={outcome.project} />
      </div>
      <Tabs.Root
        defaultValue="changes"
        className="flex min-h-0 flex-1 flex-col border-line max-[999px]:border-t min-[1000px]:max-w-[480px] min-[1000px]:border-l"
      >
        <header className="grid gap-3 border-b border-line p-4">
          <div className="flex items-center gap-2">
            <Dialog.Title className="mr-auto text-heading font-semibold">
              Suggested changes
            </Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label="Close" icon={X} />
            </Dialog.Close>
          </div>
          <p className="text-muted">Nothing has changed yet. This is only a preview.</p>
          <Tabs.List aria-label="Show" className="flex h-8">
            <Tabs.Trigger value="changes" className={tab}>
              Changes
            </Tabs.Trigger>
            <Tabs.Trigger value="files" className={tab}>
              Files
            </Tabs.Trigger>
          </Tabs.List>
        </header>
        <Tabs.Content
          value="changes"
          className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-4"
        >
          <Changes review={review} outcome={outcome} />
        </Tabs.Content>
        <Tabs.Content value="files" className="min-h-0 flex-1 overflow-y-auto p-4">
          <Files before={review.base} outcome={outcome} />
        </Tabs.Content>
        <footer className="grid gap-3 border-t border-line p-4">
          {hidden.length > 0 && (
            <label className="flex items-start gap-2.5 rounded-control px-3.5 py-2.5 outline outline-line">
              <input
                type="checkbox"
                className={box}
                checked={isAgreed}
                onChange={() => setAgreed(isAgreed ? '' : asked)}
              />
              <span>
                <span className="block font-medium">I agree to this too</span>
                {hidden.map((risk) => (
                  <span key={risk.id} className="block text-[var(--problem)]">
                    {risk.text}
                  </span>
                ))}
                <span className="block text-muted">It comes from the changes together.</span>
              </span>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={cn(primary, 'disabled:opacity-45')}
              disabled={chosen.size === 0 || !isAgreed}
              onClick={accept}
            >
              Accept {plural(chosen.size, 'change')}
            </button>
            <button type="button" className={secondary} onClick={leaveReview}>
              <ArrowLeft size={15} aria-hidden /> Back without changes
            </button>
          </div>
        </footer>
      </Tabs.Root>
    </div>
  );
}
