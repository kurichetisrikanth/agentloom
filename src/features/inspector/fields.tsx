import { Maximize2 } from 'lucide-react';
import { Switch as RadixSwitch } from 'radix-ui';
import { type KeyboardEvent, type ReactNode, useId, useState } from 'react';
import { type At, readField } from '@/core/edit/fields';
import { looksLikeSecret } from '@/core/validate/secrets';
import { cn } from '@/lib/utils';
import { endTyping, setField, typing, useProject } from '@/state/project';
import { useUi } from '@/state/ui';
import { IconButton } from '../shell/IconButton';

const box =
  'w-full rounded-xl bg-raised px-3 outline-none placeholder:text-muted focus:outline-2 focus:outline-accent aria-invalid:outline-2 aria-invalid:outline-[var(--problem)]';
const problemText = 'mt-1 text-[12.5px] text-[var(--problem)]';
const helpText = 'mt-1 text-[12.5px] text-muted';
export const labelText = 'text-[13px] text-muted';
export const linkButton = 'font-medium underline underline-offset-4';

const secret = (text: string) =>
  looksLikeSecret(text) ? `This looks like a secret. Write \${NAME} instead.` : null;

/** Back to the canvas, so the next key press acts on the selection. */
function leave(element: HTMLElement) {
  element.blur();
  const selected = document.querySelector<HTMLElement>('.react-flow__node.selected');
  selected?.focus({ preventScroll: true });
}

type InputProps = {
  label: string;
  value: string;
  onSave: (text: string) => void;
  help?: ReactNode;
  placeholder?: string;
  /** Why this text cannot be saved. The text stays in the field until it is corrected. */
  check?: ((text: string) => string | null) | undefined;
  /** An empty field goes back to the last text when the user leaves it. */
  required?: boolean;
  /** Export needs this text. */
  needed?: boolean;
  mono?: boolean;
  /** More than one row makes it a text area. */
  rows?: number;
  action?: ReactNode;
};

/** A text field that never puts anything invalid into the project. */
export function Input(p: InputProps) {
  const id = useId();
  const [draft, setDraft] = useState<{ text: string; problem: string | null } | null>(null);
  const text = draft?.text ?? p.value;
  const isEmpty = !text.trim();
  const problem = draft?.problem
    ? `Not saved. ${draft.problem}`
    : !p.check && secret(text)
      ? `${secret(text)} Export is blocked until then.`
      : null;
  const missing = p.needed && isEmpty ? 'Needed before you can export.' : null;
  const props = {
    id,
    value: text,
    placeholder: p.placeholder && `Example: ${p.placeholder}`,
    spellCheck: !p.mono,
    'aria-invalid': problem !== null,
    'aria-describedby': `${id}-about`,
    onChange: ({ target }: { target: { value: string } }) => {
      const next = target.value;
      const empty = p.required && !next.trim();
      const wrong = empty ? null : (p.check?.(next) ?? null);
      if (empty || wrong) return setDraft({ text: next, problem: wrong });
      setDraft(null);
      typing(id, () => p.onSave(next));
    },
    onBlur: () => {
      if (isEmpty) setDraft(null);
      endTyping();
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Escape' && (event.key !== 'Enter' || p.rows)) return;
      if (event.nativeEvent.isComposing || event.currentTarget.closest('[role="dialog"]')) return;
      event.preventDefault();
      event.stopPropagation();
      leave(event.currentTarget);
    },
  };
  const style = cn(box, p.mono && 'font-mono text-[13px]');
  return (
    <div>
      <div className="flex min-h-6 items-center justify-between">
        <label htmlFor={id} className={labelText}>
          {p.label}
        </label>
        {p.action}
      </div>
      {p.rows ? (
        <textarea {...props} rows={p.rows} className={cn(style, 'block resize-y py-2')} />
      ) : (
        <input
          {...props}
          className={cn(style, 'h-9')}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
      <div id={`${id}-about`}>
        {problem && <p className={problemText}>{problem}</p>}
        {(missing || p.help) && (
          <p className={helpText}>
            {missing} {p.help}
          </p>
        )}
      </div>
    </div>
  );
}

type FieldProps = Omit<InputProps, 'value' | 'onSave' | 'action'> & { at: At; field: string };

/** A field of the project document. Long texts can also be opened in the large editor. */
export function Field({ at, field, ...rest }: FieldProps) {
  const value = useProject((s) => readField(s.project, at, field));
  const openText = useUi((s) => s.openText);
  return (
    <Input
      key={`${at.list}:${at.id}`}
      {...rest}
      value={value}
      onSave={(text) => setField(at, field, text)}
      action={
        rest.rows && !rest.check ? (
          <IconButton
            label={`Open ${rest.label.toLowerCase()} in the large editor`}
            icon={Maximize2}
            className="size-7"
            onClick={() => openText({ at, field, label: rest.label })}
          />
        ) : null
      }
    />
  );
}

export const Stack = ({ children }: { children: ReactNode }) => (
  <div className="mt-3 grid gap-3">{children}</div>
);

const linesOf = (text: string) => [
  ...new Set(
    text
      .split('\n')
      .map((row) => row.trim())
      .filter(Boolean),
  ),
];

/** A list, written as one item per line. */
export function Lines({
  items,
  onSave,
  ...rest
}: Omit<InputProps, 'value' | 'onSave' | 'rows'> & {
  items: string[];
  onSave: (items: string[]) => void;
}) {
  const [text, setText] = useState(items.join('\n'));
  // Keeps a line break that was just typed, but follows undo and other changes from outside.
  const isCurrent = linesOf(text).join('\n') === items.join('\n');
  return (
    <Input
      {...rest}
      rows={Math.min(8, Math.max(3, items.length + 1))}
      value={isCurrent ? text : items.join('\n')}
      onSave={(next) => {
        setText(next);
        onSave(linesOf(next));
      }}
    />
  );
}

export function Select(p: {
  label: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
  help?: ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={cn(labelText, 'flex min-h-6 items-center')}>
        {p.label}
      </label>
      <select
        id={id}
        value={p.value}
        aria-describedby={`${id}-about`}
        className={cn(box, 'h-9')}
        onChange={(event) => p.onChange(event.target.value)}
      >
        {p.options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <p id={`${id}-about`} className={helpText}>
        {p.help}
      </p>
    </div>
  );
}

export type Choice<T extends string> = {
  value: T;
  label: string;
  about: string;
  disabled?: boolean;
};

/** One of a few options, each with its explanation. */
export function Choices<T extends string>(p: {
  label: string;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className={cn(labelText, 'pb-1')}>{p.label}</legend>
      <div className="grid gap-1">
        {p.options.map(({ value, label, about, disabled }) => (
          <label
            key={value}
            className="flex gap-2.5 rounded-xl px-3 py-2 has-checked:bg-raised has-disabled:opacity-55 has-focus-visible:outline-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={name}
              value={value}
              checked={value === p.value}
              disabled={disabled}
              onChange={() => p.onChange(value)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--accent)] outline-none"
            />
            <span>
              <span className="block font-medium">{label}</span>
              <span className="block text-[12.5px] text-muted">{about}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Switch(p: {
  label: ReactNode;
  about?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <div className="mr-auto min-w-0">
        <label htmlFor={id} className="flex flex-wrap items-center gap-x-2">
          {p.label}
        </label>
        {p.about && (
          <p id={`${id}-about`} className="text-[12.5px] text-muted">
            {p.about}
          </p>
        )}
      </div>
      <RadixSwitch.Root
        id={id}
        checked={p.checked}
        aria-describedby={p.about && `${id}-about`}
        onCheckedChange={p.onChange}
        className="mt-0.5 h-5 w-9 shrink-0 rounded-full bg-[var(--wire)] p-0.5 data-[state=checked]:bg-accent"
      >
        <RadixSwitch.Thumb className="block size-4 rounded-full bg-surface transition-transform duration-[var(--quick)] data-[state=checked]:translate-x-4" />
      </RadixSwitch.Root>
    </div>
  );
}
