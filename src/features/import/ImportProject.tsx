import { ArrowLeft, ClipboardPaste, FileArchive, FolderOpen } from 'lucide-react';
import { nanoid } from 'nanoid';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { code } from '@/components/Difference';
import { guessPaste, type PasteKind, pastePath } from '@/core/targets/copilot-harness/guess';
import { belongsTo, importFiles } from '@/core/targets/copilot-harness/import';
import { cn } from '@/lib/utils';
import { currentProject, useProject } from '@/state/project';
import { chooseFiles } from '@/storage/files';
import { canPickFolder, pickFolder } from '@/storage/folder';
import { type Given, readFiles, readFolder } from '@/storage/read';
import { Choices, Input, Select } from '../inspector/fields';
import { finishImport } from '../projects/commands';
import { primary, secondary } from '../projects/ProjectDialogs';
import { Report } from './Report';

export const scroll = '-mr-3 grid max-h-[64vh] gap-5 overflow-y-auto p-0.5 pr-3';
const problem = 'text-[var(--problem)]';
type Target = 'open' | 'new';

async function fromFolder(): Promise<Given | null> {
  if (canPickFolder()) {
    const folder = await pickFolder('read');
    return folder && (await readFolder(folder));
  }
  const files = await chooseFiles({ folder: true });
  return files.length > 0 ? readFiles(files) : null;
}

async function fromFiles(): Promise<Given | null> {
  const files = await chooseFiles({ accept: '.zip,.md,.json' });
  return files.length > 0 ? readFiles(files) : null;
}

const pasteKinds: [PasteKind, string][] = [
  ['agent', 'An agent'],
  ['skill', 'A skill or a command'],
  ['prompt', 'An old prompt file'],
  ['instruction', 'Instructions for matching files'],
  ['repository', 'copilot-instructions.md'],
  ['mcp', '.mcp.json'],
  ['project', 'An AgentLoom project file'],
];
const named: PasteKind[] = ['agent', 'skill', 'prompt', 'instruction'];

function Paste({ onRead }: { onRead: (given: Given) => void }) {
  const id = useId();
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<PasteKind | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const guess = useMemo(() => guessPaste(text), [text]);
  const kind = chosen ?? guess.kind;
  const name = typed ?? guess.name;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const files = [{ path: pastePath(kind, name), content: text }];
        onRead({ name: '', files, unreadable: [], ignored: 0 });
      }}
    >
      <div className={scroll}>
        <div>
          <label htmlFor={id} className="text-label text-muted">
            The whole file, with the lines between --- at the top
          </label>
          <textarea
            id={id}
            rows={10}
            value={text}
            spellCheck={false}
            onChange={(event) => setText(event.target.value)}
            className={cn(
              code,
              'mt-1 block w-full resize-y outline-none focus:outline-2 focus:outline-accent',
            )}
          />
        </div>
        <Select
          label="What is it?"
          value={kind}
          options={pasteKinds}
          onChange={(value) => setChosen(value as PasteKind)}
        />
        {named.includes(kind) && (
          <Input
            label="File name at work, without the ending"
            value={name}
            onSave={setTyped}
            mono
            placeholder="planner"
            help="With the same name as an item of the open project, it can update that item."
          />
        )}
      </div>
      <button
        type="submit"
        disabled={!text.trim() || (named.includes(kind) && !name.trim())}
        className={`${primary} mt-4 disabled:opacity-45`}
      >
        Read it
      </button>
    </form>
  );
}

const way =
  'flex items-start gap-3 rounded-control px-4 py-3 text-left outline outline-line hover:bg-raised';

/** Reads files, shows what is in them, and changes nothing until the user agrees. */
export function ImportProject() {
  const project = useProject((s) => s.project);
  const [page, setPage] = useState<'ways' | 'paste' | 'report'>('ways');
  const [given, setGiven] = useState<Given | null>(null);
  const [target, setTarget] = useState<Target>('new');
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page starts at its title
  useEffect(() => top.current?.focus(), [page]);

  const show = (read: Given, isPaste = false) => {
    if (read.files.length + read.unreadable.length === 0) {
      setError('There are no Copilot files in it. Choose the folder that contains .github.');
      return;
    }
    setError('');
    setSkip(new Set());
    setTarget(isPaste || belongsTo(currentProject(), read.files) ? 'open' : 'new');
    setGiven(read);
    setPage('report');
  };
  const read = (choose: () => Promise<Given | null>) => async () => {
    setError('');
    setBusy(true);
    try {
      const result = await choose();
      if (result) show(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'These files cannot be read.');
    }
    setBusy(false);
  };

  const outcome = useMemo(() => {
    if (!given) return null;
    try {
      return {
        result: importFiles(given.files, {
          into: target === 'open' ? project : undefined,
          name: given.name === '.github' ? '' : given.name,
          skip,
          newId: () => nanoid(10),
        }),
      };
    } catch (reason) {
      return { problem: reason instanceof Error ? reason.message : 'These files cannot be used.' };
    }
  }, [given, target, skip, project]);

  if (page === 'ways') {
    return (
      <div className="grid gap-4">
        <p>
          Bring in the files Copilot uses, from any project, or the ones you exported from here and
          changed at work. You see what is in them first.
        </p>
        {error && (
          <p role="alert" className={problem}>
            {error}
          </p>
        )}
        <div className="grid gap-2">
          <button type="button" className={way} disabled={busy} onClick={read(fromFolder)}>
            <FolderOpen size={18} aria-hidden className="mt-0.5 shrink-0" />
            <span>
              <span className="block font-semibold">Choose a folder</span>
              <span className="block text-muted">
                The project folder, or its .github folder. Only Copilot files are read.
              </span>
            </span>
          </button>
          <button type="button" className={way} disabled={busy} onClick={read(fromFiles)}>
            <FileArchive size={18} aria-hidden className="mt-0.5 shrink-0" />
            <span>
              <span className="block font-semibold">Choose a ZIP or single files</span>
              <span className="block text-muted">One ZIP, or several .md and .json files.</span>
            </span>
          </button>
          <button type="button" className={way} onClick={() => setPage('paste')}>
            <ClipboardPaste size={18} aria-hidden className="mt-0.5 shrink-0" />
            <span>
              <span className="block font-semibold">Paste the text of a file</span>
              <span className="block text-muted">When you cannot take files out of work.</span>
            </span>
          </button>
        </div>
        <p className="text-muted">Nothing leaves this browser, and nothing in the files is run.</p>
      </div>
    );
  }

  const back = (
    <div className="mb-3 flex items-center gap-3">
      <button
        type="button"
        className={secondary}
        onClick={() => {
          setGiven(null);
          setPage('ways');
        }}
      >
        <ArrowLeft size={15} aria-hidden /> Back
      </button>
      <h3 ref={top} tabIndex={-1} className="font-semibold outline-none">
        {page === 'paste' ? 'Paste the text of a file' : 'What was found'}
      </h3>
    </div>
  );
  if (page === 'paste') {
    return (
      <>
        {back}
        <Paste onRead={(pasted) => show(pasted, true)} />
      </>
    );
  }

  const result = outcome?.result;
  const taken = result?.found.filter(
    ({ status, skipped }) => !skipped && ['new', 'changed'].includes(status),
  );
  const fromFile = result?.from === 'file';
  // An unchanged project file can still be opened. For the open project, something has to change.
  const canFinish = !!result && (fromFile || (taken?.length ?? 0) > 0);
  return (
    <>
      {back}
      <div className={scroll}>
        {outcome?.problem && (
          <p role="alert" className={problem}>
            {outcome.problem}
          </p>
        )}
        {fromFile ? (
          <p>
            The project file is included, so the workflow of <strong>{result.project.name}</strong>{' '}
            is complete. Changes made in the other files are brought into it.
          </p>
        ) : (
          <Choices
            label="Where to put it"
            value={target}
            onChange={setTarget}
            options={[
              {
                value: 'open',
                label: `Into the open project, ${project.name}`,
                about:
                  'Files it has written are compared with it. Others are added to its library. You can undo it.',
              },
              {
                value: 'new',
                label: 'A new project',
                about:
                  'Agents, instructions and skills go to its library. Markdown does not hold the lines between steps, so the canvas starts empty.',
              },
            ]}
          />
        )}
        {result && given && (
          <Report
            result={result}
            given={given}
            onSkip={(path, on) =>
              setSkip((old) => {
                const next = new Set(old);
                if (on) next.add(path);
                else next.delete(path);
                return next;
              })
            }
          />
        )}
      </div>
      <button
        type="button"
        className={`${primary} mt-4 disabled:opacity-45`}
        disabled={!canFinish}
        onClick={() => result && finishImport(result)}
      >
        {fromFile || target === 'new' ? 'Open the project' : 'Update the open project'}
      </button>
    </>
  );
}
