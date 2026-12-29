import { type ReactNode, useId } from 'react';
import { Difference } from '@/components/Difference';
import type { Found, ImportResult } from '@/core/targets/copilot-harness/import';
import type { Given } from '@/storage/read';

const mono = 'font-mono text-label';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-2">
      <h4 id={id} className="font-semibold">
        {title}
      </h4>
      {children}
    </section>
  );
}

const Notes = ({ notes }: { notes: string[] }) => (
  <>
    {notes.map((note) => (
      <p key={note} className="break-words text-muted">
        {note}
      </p>
    ))}
  </>
);

function Item({ item, onSkip }: { item: Found; onSkip?: (path: string, on: boolean) => void }) {
  const { path, kind, notes, change, rest, skipped } = item;
  const name = (
    <span className="min-w-0">
      <span className="font-medium">{kind}</span>{' '}
      <span className={`${mono} break-all text-muted`}>{path}</span>
    </span>
  );
  return (
    <li className="grid gap-1 rounded-control px-4 py-2.5 outline outline-line">
      {onSkip ? (
        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
            checked={!skipped}
            onChange={({ target }) => onSkip(path, !target.checked)}
          />
          {name}
        </label>
      ) : (
        <p>{name}</p>
      )}
      <Notes notes={notes} />
      {change && <Difference {...change} names={['In the project', 'In the file']} />}
      {rest && (
        <details className="mt-1" open={!change}>
          <summary className="cursor-default font-medium">
            {change
              ? 'Some lines cannot be brought back. The next export writes:'
              : 'The next export changes this file too:'}
          </summary>
          <Difference
            before={rest.after}
            after={rest.before}
            names={['In the file', 'Next export']}
          />
        </details>
      )}
    </li>
  );
}

/** What was found in the files, what became of it, and what was not understood. */
export function Report(p: {
  result: ImportResult;
  given: Given;
  onSkip: (path: string, on: boolean) => void;
}) {
  const { found, missing } = p.result;
  const of = (test: (item: Found) => boolean) => found.filter(test);
  const isProjectFile = ({ kind }: Found) => kind === 'Project file';
  const failed = of(({ status }) => status === 'failed');
  const taken = of((item) => item.status === 'new' && !isProjectFile(item));
  const same = of(({ status }) => status === 'same');
  const groups: [string, Found[], boolean][] = [
    ['Changed since the export', of(({ status }) => status === 'changed'), true],
    ['Found', taken.filter(({ converted }) => !converted), true],
    ['Converted', taken.filter(({ converted }) => converted), true],
    ['Changes because it shares something', same.filter(({ rest }) => rest), false],
    ['Not taken', of(({ status }) => status === 'left'), false],
  ];
  const plain = same.filter(({ rest }) => !rest);
  return (
    <>
      {failed.length + p.given.unreadable.length > 0 && (
        <Section title="Not understood">
          <ul className="grid gap-2">
            {failed.map((item) => (
              <Item key={item.path} item={item} />
            ))}
            {p.given.unreadable.map(({ path, reason }) => (
              <Item key={path} item={{ path, status: 'failed', kind: 'File', notes: [reason] }} />
            ))}
          </ul>
        </Section>
      )}
      {groups.map(
        ([title, items, canSkip]) =>
          items.length > 0 && (
            <Section key={title} title={title}>
              <ul className="grid gap-2">
                {items.map((item) => (
                  <Item key={item.path} item={item} {...(canSkip && { onSkip: p.onSkip })} />
                ))}
              </ul>
            </Section>
          ),
      )}
      {plain.length > 0 && (
        <Section title="Not changed">
          <ul className={`${mono} grid gap-0.5 text-muted`}>
            {plain.map(({ path }) => (
              <li key={path} className="break-all">
                {path}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {missing.length > 0 && (
        <Section title="In the project, but not among the files">
          <ul className={`${mono} grid gap-0.5 text-muted`}>
            {missing.map((path) => (
              <li key={path} className="break-all">
                {path}
              </li>
            ))}
          </ul>
          <p className="text-muted">They stay in the project. Delete them there if you want.</p>
        </Section>
      )}
      {p.given.ignored > 0 && (
        <p className="text-muted">
          {p.given.ignored} other file{p.given.ignored === 1 ? ' was' : 's were'} not read, because
          Copilot does not use {p.given.ignored === 1 ? 'it' : 'them'} for agents.
        </p>
      )}
    </>
  );
}
