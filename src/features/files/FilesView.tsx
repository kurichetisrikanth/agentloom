import { PencilLine } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CopyButton } from '@/components/CopyButton';
import { type LinkedFile, partSizes, sameItem } from '@/core/compile/linked';
import { itemName } from '@/core/compile/names';
import type { At } from '@/core/edit/fields';
import { DEFAULT_AGENT_SIZE } from '@/core/model/project';
import { cn } from '@/lib/utils';
import { useCanvas } from '@/state/canvas';
import { useCompiled } from '@/state/compiled';
import { useProject, useShown } from '@/state/project';
import { showSource } from '../canvas/commands';
import { focusInspector } from '../inspector/focus';
import { secondary } from '../projects/ProjectDialogs';
import { fileFor, isShown, regionsOf, selectedItems } from './regions';

const number = new Intl.NumberFormat();

/** How large a file is, and what takes the space. */
function Size({ file }: { file: LinkedFile }) {
  const project = useProject((s) => s.project);
  const limit = project.target.agentSizeLimit ?? DEFAULT_AGENT_SIZE;
  const parts = useMemo(() => partSizes(file), [file]);
  const { length } = file.content;
  const isAgent = file.owner?.list === 'agents';
  const isLarge = isAgent && length > limit;
  const nameOf = (at: At | undefined) => {
    if (!at) return 'General text';
    if (sameItem(at, file.owner)) return isAgent ? "The agent's own text" : 'Its own text';
    return itemName(project, at);
  };
  const total = `${number.format(length)}${isAgent ? ` of ${number.format(limit)}` : ''} characters`;
  if (parts.length < 2) return <p className="text-muted">{total}</p>;
  return (
    <details>
      <summary className={isLarge ? 'font-semibold' : 'text-muted'}>
        {total}
        {isLarge && ', over your limit'}. What takes the space?
      </summary>
      <ol className="mt-2 grid max-h-40 gap-1 overflow-y-auto pr-2">
        {parts.map(({ at, size }) => (
          <li key={`${at?.list}-${at?.id}`} className="flex gap-3 tabular-nums">
            <span className="mr-auto truncate">{nameOf(at)}</span>
            <span>{number.format(size)}</span>
            <span className="w-10 text-right text-muted">{Math.round((size / length) * 100)}%</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** `.github/agents/planner.agent.md` is shown as a folder and a name. */
function FileList(p: { files: LinkedFile[]; current: string; onOpen: (path: string) => void }) {
  return (
    <ul className="flex gap-1 overflow-x-auto p-1 @min-[640px]:grid @min-[640px]:w-52 @min-[640px]:shrink-0 @min-[640px]:content-start @min-[640px]:overflow-y-auto">
      {p.files.map(({ path }) => {
        const parts = path.split('/');
        // Every skill is called SKILL.md, so its folder is part of its name.
        const keep = parts.at(-1) === 'SKILL.md' ? 2 : 1;
        return (
          <li key={path} className="min-w-0 shrink-0">
            <button
              type="button"
              title={path}
              aria-current={path === p.current}
              onClick={() => p.onOpen(path)}
              className="w-full rounded-control px-3 py-1.5 text-left hover:bg-raised aria-[current=true]:bg-raised aria-[current=true]:font-semibold"
            >
              <span className="block truncate text-caption font-normal text-muted">
                {parts.slice(0, -keep).join('/') || 'Project root'}
              </span>
              <span className="block truncate">{parts.slice(-keep).join('/')}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function FileText({ file, items }: { file: LinkedFile; items: At[] }) {
  const project = useProject((s) => s.project);
  const regions = useMemo(() => regionsOf(file), [file]);
  const box = useRef<HTMLDivElement>(null);
  const shown = JSON.stringify(items);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls when another item or file is shown
  useEffect(() => {
    box.current?.querySelector('[data-shown="true"]')?.scrollIntoView({ block: 'start' });
  }, [shown, file.path]);
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto py-2 font-mono text-note">
      {regions.map((region) => {
        const { at, line } = region;
        // A browser does not draw the last line break of a block.
        const text = region.text.endsWith('\n') ? `${region.text}\n` : region.text;
        const on = isShown(region, items);
        const look = cn(
          'block w-full border-l-[3px] border-transparent px-4 text-left leading-[1.65] break-words whitespace-pre-wrap select-text scroll-mt-10',
          on && 'border-accent bg-raised',
        );
        if (!at) {
          return (
            <p key={line} className={look}>
              {text}
            </p>
          );
        }
        return (
          <button
            key={line}
            type="button"
            title={`From ${itemName(project, at)}`}
            data-shown={on}
            aria-pressed={on}
            className={cn(look, 'hover:bg-raised')}
            onClick={() => {
              // Dragging over the text selects it, so that must not jump anywhere.
              if (!window.getSelection()?.toString()) showSource(at, file.owner);
            }}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

/** The files as they will be exported, linked to the canvas beside them. */
export function FilesView() {
  const { preview, files, problems } = useCompiled();
  const nodes = useCanvas((s) => s.nodes);
  const item = useCanvas((s) => s.item);
  const project = useShown((shown) => shown);
  const [path, setPath] = useState<string | null>(null);
  const items = selectedItems(project, nodes, item);
  const selection = JSON.stringify(items);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new selection opens another file
  useEffect(() => setPath((old) => fileFor(preview, items, old)), [selection]);

  const file = preview.find((entry) => entry.path === path) ?? preview[0];
  if (!file) {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-semibold">No files yet</h1>
          <p className="mt-1 text-muted">Add an agent in Design, and its file appears here.</p>
        </div>
      </div>
    );
  }
  const errors = problems.filter(({ level }) => level === 'error').length;
  const isBlocked = files.length === 0;
  return (
    <section
      aria-label="Files"
      className="@container flex h-full flex-col border-l border-line bg-surface pt-(--head)"
    >
      {isBlocked && (
        <p className="mx-4 mb-2 rounded-control bg-raised px-4 py-2.5">
          <strong>This is a draft.</strong> Fix {errors} problem{errors === 1 ? '' : 's'} before you
          export or copy.
        </p>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1 px-2 @min-[640px]:flex-row">
        <FileList files={preview} current={file.path} onOpen={setPath} />
        <article aria-label={file.path} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="grid gap-2 border-b border-line px-4 pt-1 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="mr-auto min-w-0 font-mono text-label font-semibold break-all">
                {file.path}
              </h2>
              {items.length > 0 && (
                <button
                  type="button"
                  className={`${secondary} h-8 shrink-0 gap-1.5 px-3 text-label`}
                  onClick={focusInspector}
                >
                  <PencilLine size={14} aria-hidden /> Edit
                </button>
              )}
              <CopyButton label="Copy file" text={file.content} disabled={isBlocked} />
            </div>
            <Size file={file} />
          </header>
          <FileText key={file.path} file={file} items={items} />
        </article>
      </div>
    </section>
  );
}
