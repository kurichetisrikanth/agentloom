import { TriangleAlert } from 'lucide-react';
import { useId, useMemo } from 'react';
import { CopyButton } from '@/components/CopyButton';
import { code } from '@/components/Difference';
import {
  buildMessage,
  canAsk,
  correctionMessage,
  MAX_MESSAGE,
  type Request,
} from '@/core/ai/message';
import type { Sensitive } from '@/core/ai/sensitive';
import { list } from '@/core/compile/markdown';
import type { At } from '@/core/edit/fields';
import { mainFlow } from '@/core/edit/flow';
import type { Project } from '@/core/model/project';
import { cn } from '@/lib/utils';
import { readPasted, setAi, useAi } from '@/state/ai';
import { useCanvas } from '@/state/canvas';
import { useShown } from '@/state/project';
import { describeItem } from '../canvas/describe';
import { scroll } from '../import/ImportProject';
import { Choices, labelText, Select, Switch } from '../inspector/fields';
import { primary } from '../projects/ProjectDialogs';

const kinds: [Request['kind'], string][] = [
  ['own', 'Change something'],
  ['create', 'Create a workflow'],
  ['improve', 'Improve a text'],
  ['gaps', 'Find gaps'],
];
const ask: Record<Request['kind'], { label: string; example: string }> = {
  own: { label: 'What should change?', example: 'Add a security review before the final step.' },
  create: {
    label: 'What should the workflow achieve?',
    example: 'Turn a bug report into a tested fix, and let me approve the plan first.',
  },
  improve: {
    label: 'What should be better? You can leave this empty.',
    example: 'It is too vague about tests.',
  },
  gaps: {
    label: 'What matters most to you? You can leave this empty.',
    example: 'Nothing should reach users without a check.',
  },
};
const names: Record<Sensitive, string> = { secret: 'a secret', address: 'an internal address' };
const field = cn(
  code,
  'mt-1 block w-full resize-y font-sans text-[14px] outline-none focus:outline-2 focus:outline-accent',
);
const heading = 'text-[15px] font-semibold';

/** Everything with a text that can be improved, by a key for the list. */
function textsOf(project: Project): [string, At, string][] {
  const entry = (at: At, name: string): [string, At, string] => [`${at.list}:${at.id}`, at, name];
  return [
    ...project.agents.map(({ id, name }) => entry({ list: 'agents', id }, `Agent: ${name}`)),
    ...project.instructions.map(({ id, title }) =>
      entry({ list: 'instructions', id }, `Instruction: ${title}`),
    ),
    ...project.skills.map(({ id, title, kind }) =>
      entry({ list: 'skills', id }, `${kind === 'prompt' ? 'Prompt' : 'Skill'}: ${title}`),
    ),
    ...mainFlow(project).nodes.flatMap((node) =>
      node.type === 'prompt'
        ? [entry({ list: 'steps', id: node.id }, `Prompt step: ${node.title}`)]
        : [],
    ),
  ];
}

function Kinds() {
  const kind = useAi((s) => s.kind);
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">What do you want to do?</legend>
      <div className="flex flex-wrap gap-1.5">
        {kinds.map(([value, label]) => (
          <label
            key={value}
            className="flex h-9 cursor-pointer items-center rounded-full px-3.5 font-medium outline outline-line hover:bg-raised has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={kind === value}
              onChange={() => setAi({ kind: value })}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Asks any AI chat for a change, through the clipboard. Nothing is sent from here. */
export function EditWithAi() {
  const id = useId();
  const project = useShown((shown) => shown);
  const selected = useCanvas((s) => s.nodes);
  const { kind, text, at, onlySelection, hide, pasted, problem } = useAi();
  const texts = useMemo(() => textsOf(project), [project]);
  const target = texts.find(([key]) => key === `${at?.list}:${at?.id}`) ?? texts[0];
  // Start and End have no text, so selecting only them is not a selection.
  const selection = selected.filter((item) => {
    const type = describeItem(project, item)?.kind;
    return type && type !== 'start' && type !== 'end';
  });
  const canSelect = selection.length > 0 && (kind === 'own' || kind === 'gaps');
  const isPart = canSelect && onlySelection;

  const request: Request | null =
    kind === 'improve' ? (target ? { kind, at: target[1], text } : null) : { kind, text };
  const isReady = !!request && canAsk(request);
  const message = request
    ? buildMessage(project, request, { hide, selection: isPart ? selection : undefined })
    : null;
  const inProject = message?.flagged.filter(({ where }) => where !== 'Your request') ?? [];
  const inRequest = message?.flagged.find(({ where }) => where === 'Your request');
  const hasSteps = mainFlow(project).nodes.length > 2;

  return (
    <div className={cn(scroll, 'max-h-[78vh]')}>
      <p>
        Works with any AI chat, such as Copilot at work. You copy a message into the chat and paste
        its answer here. This page sends nothing itself, and your project changes only after you
        have seen and accepted the changes.
      </p>
      <div className="grid gap-6 min-[1000px]:grid-cols-2">
        <section aria-labelledby={`${id}-1`} className="grid content-start gap-3">
          <h3 id={`${id}-1`} className={heading}>
            1. Say what you want and copy the message
          </h3>
          <Kinds />
          {kind === 'improve' &&
            (target ? (
              <Select
                label="Which text?"
                value={target[0]}
                options={texts.map(([key, , name]) => [key, name])}
                onChange={(key) =>
                  setAi({ at: texts.find((entry) => entry[0] === key)?.[1] ?? null })
                }
              />
            ) : (
              <p className="text-muted">This project has no texts yet. Add an agent first.</p>
            ))}
          <div>
            <label htmlFor={`${id}-text`} className={labelText}>
              {ask[kind].label}
            </label>
            <textarea
              id={`${id}-text`}
              rows={2}
              value={text}
              placeholder={`Example: ${ask[kind].example}`}
              onChange={(event) => setAi({ text: event.target.value })}
              className={field}
            />
            {inRequest && (
              <p className="mt-1 text-[12.5px] text-[var(--problem)]">
                Your request looks like it contains{' '}
                {list(inRequest.what.map((what) => names[what]))}. It is copied as you wrote it.
              </p>
            )}
            {kind === 'create' && hasSteps && (
              <p className="mt-1 text-[12.5px] text-muted">
                This project already has steps, so the AI will build on them. For a separate
                workflow, start a new project first.
              </p>
            )}
          </div>
          {canSelect && (
            <Choices
              label="What the AI gets to read"
              value={isPart ? 'part' : 'all'}
              onChange={(value) => setAi({ onlySelection: value === 'part' })}
              options={[
                { value: 'all', label: 'The whole workflow', about: 'Best for most changes.' },
                {
                  value: 'part',
                  label: `Only the selection, ${selection.length} item${selection.length === 1 ? '' : 's'}`,
                  about: 'The rest is only named. Shorter, and less leaves this page.',
                },
              ]}
            />
          )}
          {inProject.length > 0 && (
            <div className="grid gap-2 rounded-xl px-4 py-3 outline outline-line">
              <p className="flex gap-2 font-medium">
                <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
                Some texts should perhaps not go into a chat
              </p>
              <ul className="text-muted">
                {inProject.map(({ where, what }) => (
                  <li key={where}>
                    {where}: looks like {list(what.map((item) => names[item]))}
                  </li>
                ))}
              </ul>
              <Switch
                label="Leave these lines out"
                about="The AI sees that a line is missing, and cannot change that text."
                checked={hide}
                onChange={(on) => setAi({ hide: on })}
              />
            </div>
          )}
          {isReady && message && (
            <div>
              <div className="flex items-center gap-3">
                <h4 id={`${id}-copy`} className={cn(labelText, 'mr-auto')}>
                  Exactly this will be copied, {message.text.length.toLocaleString()} characters
                </h4>
                <CopyButton
                  label="Copy message"
                  text={message.text}
                  disabled={message.isTooLong}
                  className="bg-accent px-4 text-on-accent"
                />
              </div>
              {message.isTooLong ? (
                <p role="alert" className="text-[var(--problem)]">
                  This is more than {MAX_MESSAGE.toLocaleString()} characters, even with short
                  texts. Select some steps on the canvas first, and send only those.
                </p>
              ) : (
                message.isShortened && (
                  <p className="text-muted">
                    Long texts are shortened to fit. The AI cannot change those. To change one,
                    choose Improve a text, or select its step first.
                  </p>
                )
              )}
              <textarea
                readOnly
                aria-labelledby={`${id}-copy`}
                rows={7}
                value={message.text}
                className={cn(field, 'font-mono text-[12.5px]')}
              />
            </div>
          )}
        </section>
        <form
          aria-labelledby={`${id}-2`}
          className="grid content-start gap-3 max-[999px]:border-t max-[999px]:border-line max-[999px]:pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            readPasted();
          }}
        >
          <h3 id={`${id}-2`} className={heading}>
            2. Paste the answer of the chat
          </h3>
          <div>
            <label htmlFor={`${id}-answer`} className={labelText}>
              The whole answer, also with text around the code block
            </label>
            <textarea
              id={`${id}-answer`}
              rows={14}
              value={pasted}
              spellCheck={false}
              onChange={(event) => setAi({ pasted: event.target.value, problem: '' })}
              className={cn(field, 'font-mono text-[12.5px]')}
            />
          </div>
          {problem && (
            <div role="alert" className="grid justify-items-start gap-2">
              <p className="text-[var(--problem)]">{problem}</p>
              <CopyButton
                label="Copy a correction for the chat"
                text={correctionMessage([problem])}
              />
            </div>
          )}
          <button
            type="submit"
            disabled={!pasted.trim()}
            className={cn(primary, 'justify-self-start disabled:opacity-45')}
          >
            Show the changes
          </button>
        </form>
      </div>
    </div>
  );
}
