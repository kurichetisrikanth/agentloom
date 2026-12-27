import { Download, FolderOpen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CopyButton } from '@/components/CopyButton';
import { diffLines, shortDiff } from '@/core/export/diff';
import { type Shell, scriptFile, scriptNames, setupScript } from '@/core/export/script';
import type { OutputFile } from '@/core/problems';
import { mergeInstructions } from '@/core/targets/copilot-harness/instructions';
import { paths } from '@/core/targets/copilot-harness/paths';
import type { RunStep } from '@/core/targets/target';
import { cn } from '@/lib/utils';
import { downloadText } from '@/storage/files';
import { type Compared, compareFolder, pickFolder, writeCompared } from '@/storage/folder';
import { Choices } from '../inspector/fields';
import { primary, secondary } from '../projects/ProjectDialogs';

export const scroll = '-mr-3 grid max-h-[64vh] gap-5 overflow-y-auto p-0.5 pr-3';
const code = 'rounded-xl bg-raised p-3 font-mono text-[12.5px] leading-[1.6]';
const paths13 = 'mt-1 grid gap-0.5 font-mono text-[13px] text-muted';
const problem = 'text-[var(--problem)]';
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'The folder cannot be used.';

function Difference({ file }: { file: Compared }) {
  const rows = useMemo(() => shortDiff(diffLines(file.now ?? '', file.content)), [file]);
  return (
    <div className={cn(code, 'mt-1.5 max-h-60 overflow-auto')}>
      {rows.map((row, i) => {
        // Rows never move, so their place is their identity.
        const key = `${i}`;
        if (row.kind === 'gap') {
          return (
            <p key={key} className="text-muted">
              {row.count} unchanged line{row.count === 1 ? '' : 's'}
            </p>
          );
        }
        const [sign, say] = { same: [' ', ''], old: ['-', 'In the folder: '], new: ['+', 'New: '] }[
          row.kind
        ];
        return (
          <p
            key={key}
            className={cn(
              'break-words whitespace-pre-wrap',
              row.kind === 'same' && 'text-muted',
              row.kind === 'old' && 'line-through decoration-muted',
              row.kind === 'new' && 'font-semibold',
            )}
          >
            <span aria-hidden>{sign} </span>
            <span className="sr-only">{say}</span>
            {row.text}
          </p>
        );
      })}
    </div>
  );
}

const Paths = ({ title, files }: { title: string; files: Compared[] }) =>
  files.length === 0 ? null : (
    <section>
      <h3 className="font-semibold">{title}</h3>
      <ul className={paths13}>
        {files.map(({ path }) => (
          <li key={path} className="break-all">
            {path}
          </li>
        ))}
      </ul>
    </section>
  );

/** Writes into a folder. A file that is different there is kept unless the user ticks it. */
export function FolderExport(p: { files: OutputFile[]; onDone: (message: string) => void }) {
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [compared, setCompared] = useState<Compared[]>([]);
  const [replace, setReplace] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const guard = (work: () => Promise<void>) => async () => {
    setError('');
    setBusy(true);
    await work().catch((reason) => {
      setFolder(null);
      setError(messageOf(reason));
    });
    setBusy(false);
  };
  const choose = guard(async () => {
    const picked = await pickFolder();
    if (!picked) return;
    setCompared(await compareFolder(picked, p.files));
    setReplace([]);
    setFolder(picked);
  });
  const of = (status: Compared['status']) => compared.filter((file) => file.status === status);
  const different = of('different');
  const chosen = [...of('new'), ...different.filter(({ path }) => replace.includes(path))];
  const kept = different.length - (chosen.length - of('new').length);
  const write = guard(async () => {
    if (!folder) return;
    await writeCompared(folder, chosen);
    p.onDone(
      `${chosen.length} file${chosen.length === 1 ? '' : 's'} written to ${folder.name}.${
        kept > 0 ? ` ${kept} different file${kept === 1 ? ' was' : 's were'} left as they are.` : ''
      }`,
    );
  });
  return (
    <>
      <div className={scroll}>
        <p>
          Choose the root folder of your project. You see what would change first. Nothing is
          replaced unless you tick it.
        </p>
        {error && (
          <p role="alert" className={problem}>
            {error}
          </p>
        )}
        {folder && (
          <>
            {different.length > 0 && (
              <section>
                <h3 className="font-semibold">Different in {folder.name}</h3>
                <ul className="mt-1 grid gap-2">
                  {different.map((file) => (
                    <li key={file.path}>
                      <label className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--accent)]"
                          checked={replace.includes(file.path)}
                          onChange={({ target }) =>
                            setReplace((old) =>
                              target.checked
                                ? [...old, file.path]
                                : old.filter((path) => path !== file.path),
                            )
                          }
                        />
                        <span>
                          Replace <code className="font-mono text-[13px]">{file.path}</code>
                        </span>
                      </label>
                      <Difference file={file} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <Paths title="New" files={of('new')} />
            <Paths title="Already the same" files={of('same')} />
          </>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        {folder && (
          <button
            type="button"
            className={`${primary} disabled:opacity-45`}
            disabled={busy || chosen.length === 0}
            onClick={write}
          >
            Write {chosen.length} file{chosen.length === 1 ? '' : 's'}
          </button>
        )}
        <button
          type="button"
          className={`${folder ? secondary : `${primary} flex items-center gap-2`} disabled:opacity-45`}
          disabled={busy}
          onClick={choose}
        >
          <FolderOpen size={16} aria-hidden />{' '}
          {folder ? 'Choose another folder' : 'Choose a folder'}
        </button>
      </div>
    </>
  );
}

const commands: Record<Shell, string> = {
  powershell: `.\\${scriptNames.powershell}`,
  bash: `bash ${scriptNames.bash}`,
};

/** One text file that creates all the others. */
export function ScriptExport({ files }: { files: OutputFile[] }) {
  const [shell, setShell] = useState<Shell>('powershell');
  const text = useMemo(() => setupScript(shell, files), [shell, files]);
  return (
    <>
      <div className={scroll}>
        <p>
          A script you can read before you run it. It creates the files below the current folder. If
          one of them already exists, it says which and writes nothing.
        </p>
        <Choices
          label="For"
          value={shell}
          onChange={setShell}
          options={[
            { value: 'powershell', label: 'PowerShell', about: 'On Windows.' },
            { value: 'bash', label: 'Bash', about: 'On Linux, macOS and Git Bash.' },
          ]}
        />
        <ol className="grid list-decimal gap-1 pl-5">
          <li>
            Save it in the root folder of your project as{' '}
            <code className="font-mono text-[13px]">{scriptNames[shell]}</code>.
            {shell === 'powershell' && ' If you copy it into an editor, save it as UTF-8 with BOM.'}
          </li>
          <li>
            Open a terminal in that folder and run{' '}
            <code className="font-mono text-[13px]">{commands[shell]}</code>. Then delete the
            script.
          </li>
        </ol>
        {shell === 'powershell' && (
          <p className="text-muted">
            If your organization blocks scripts, use the ZIP or copy the files one by one.
          </p>
        )}
        <textarea
          readOnly
          aria-label="Setup script"
          value={text}
          rows={10}
          className={cn(code, 'w-full resize-y whitespace-pre')}
        />
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className={`${primary} flex items-center gap-2`}
          onClick={() => downloadText(scriptNames[shell], scriptFile(shell, files))}
        >
          <Download size={16} aria-hidden /> Download {scriptNames[shell]}
        </button>
        <CopyButton label="Copy script" text={text} className="h-9 px-4 text-[14px]" />
      </div>
    </>
  );
}

const changes = {
  added: 'The block is added at the end.',
  replaced: 'The older block is replaced. Everything else stays as it is.',
  none: 'Your file already has exactly this block.',
};

/** Helps to add the shared instructions to a file that the user may already have. */
export function MergeHelp({ block }: { block: string }) {
  const [existing, setExisting] = useState('');
  const merged = useMemo(() => mergeInstructions(existing, block), [existing, block]);
  const box = cn(
    code,
    'mt-1 block w-full resize-y outline-none focus:outline-2 focus:outline-accent',
  );
  return (
    <div className={scroll}>
      <p>
        Your whole-project instructions belong in{' '}
        <code className="font-mono text-[13px]">{paths.repositoryInstructions}</code>. That file may
        already exist at work, so it is never exported.
      </p>
      <section className="grid justify-items-start gap-2">
        <h3 className="font-semibold">If it does not exist, or has no such block yet</h3>
        <p>Copy the block to the end of the file. Keep the two marker lines.</p>
        <CopyButton label="Copy the block" text={block} />
      </section>
      <section className="grid gap-3">
        <h3 className="font-semibold">Or let AgentLoom put it in the right place</h3>
        <label>
          Paste the file you have now
          <textarea
            rows={6}
            value={existing}
            spellCheck={false}
            className={box}
            onChange={(event) => setExisting(event.target.value)}
          />
        </label>
        {existing.trim() &&
          (merged.ok ? (
            <div className="grid justify-items-start gap-2">
              <label className="w-full">
                The merged file
                <textarea readOnly rows={8} value={merged.text} className={box} />
              </label>
              <p className="text-muted">
                {changes[merged.change]} What you paste stays in this window and is not saved.
              </p>
              <CopyButton label="Copy the merged file" text={merged.text} />
            </div>
          ) : (
            <p role="alert" className={problem}>
              {merged.problem}
            </p>
          ))}
      </section>
    </div>
  );
}

/** What to do at work, with a button to copy each message. */
export function RunPanel({ steps, message }: { steps: RunStep[]; message: string }) {
  return (
    <div className={scroll}>
      {message && (
        <output className="block rounded-xl bg-raised px-4 py-3 font-medium">{message}</output>
      )}
      <p>
        First run <strong>Chat: Open Customizations</strong> in VS Code and check that everything is
        listed. Then start a new chat with <strong>Copilot</strong> as the session target. The same
        steps are in {paths.runGuide}.
      </p>
      <ol className="grid gap-2">
        {steps.map((step, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: two steps can be the same, and the list never changes order
            key={i}
            className="grid gap-1.5 rounded-xl px-4 py-3 outline outline-line"
          >
            <h3 className="font-semibold">{step.title}</h3>
            {step.select && (
              <p>
                Select the agent <strong>{step.select}</strong>
              </p>
            )}
            {step.send && (
              <div className="flex items-center gap-2 rounded-xl bg-raised py-1 pr-1 pl-3">
                <code className="mr-auto min-w-0 font-mono text-[13px] break-words">
                  {step.send}
                </code>
                <CopyButton label="Copy" text={step.send} />
              </div>
            )}
            {step.checklist && (
              <ul className="grid list-disc gap-0.5 pl-5">
                {step.checklist.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {step.note && <p>{step.note}</p>}
            {step.expect && <p className="text-muted">You should get: {step.expect}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}
