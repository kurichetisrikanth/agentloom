import { lazy, Suspense } from 'react';
import { placeholders, variables } from '@/core/compile/markdown';
import { find, readField } from '@/core/edit/fields';
import { looksLikeSecret } from '@/core/validate/secrets';
import { setField, useProject } from '@/state/project';
import type { TextField } from '@/state/ui';
import { UsedBy } from '../inspector/UsedBy';

// Loaded when it is first opened, because it is the largest part of the app.
const Markdown = lazy(() => import('./Markdown'));

const number = new Intl.NumberFormat();
const count = (n: number, word: string) => `${number.format(n)} ${word}${n === 1 ? '' : 's'}`;

function Names({ label, names }: { label: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted">{label}</span>
      {names.map((name) => (
        <code key={name} className="rounded-lg bg-raised px-2 py-0.5 font-mono text-[12.5px]">
          {`{{${name}}}`}
        </code>
      ))}
    </p>
  );
}

/** A large editor for one text of the project. Every change is saved at once. */
export function TextEditor({ at, field, label }: TextField) {
  const text = useProject((s) => readField(s.project, at, field));
  const owner = useProject((s) => {
    const item = find(s.project, at);
    if (!item) return '';
    if ('agentId' in item) return s.project.agents.find((a) => a.id === item.agentId)?.name;
    if ('skillId' in item) return s.project.skills.find((a) => a.id === item.skillId)?.title;
    return 'name' in item ? item.name : 'title' in item ? item.title : '';
  });
  return (
    <div className="grid gap-3 text-[13px]">
      <p className="-mt-3 text-muted">{owner}</p>
      <div className="h-[min(56vh,560px)] overflow-hidden rounded-xl bg-raised focus-within:outline-2 focus-within:outline-accent">
        <Suspense fallback={<p className="p-4 text-muted">Opening the editor</p>}>
          <Markdown
            label={`${label}, ${owner}`}
            value={text}
            onChange={(next) => setField(at, field, next)}
          />
        </Suspense>
      </div>
      {looksLikeSecret(text) && (
        <p className="text-[var(--problem)]">
          {`This looks like a secret. Write \${NAME} instead. Export is blocked until then.`}
        </p>
      )}
      <Names label="From the conversation" names={variables(text)} />
      <Names label="To fill in at work" names={placeholders(text)} />
      <div className="flex flex-wrap justify-between gap-x-6">
        <UsedBy at={at} />
        <p className="text-[12.5px] text-muted tabular-nums">
          {count(text.length, 'character')}, {count(text ? text.split('\n').length : 0, 'line')}
        </p>
      </div>
    </div>
  );
}
