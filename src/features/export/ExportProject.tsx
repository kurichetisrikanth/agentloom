import { CircleAlert, Download, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { compile } from '@/core/compile/compile';
import type { Problem } from '@/core/problems';
import { useProject } from '@/state/project';
import { useUi } from '@/state/ui';
import { downloadZip } from '@/storage/files';
import { goTo } from '../canvas/commands';
import { linkButton } from '../inspector/fields';
import { primary } from '../projects/ProjectDialogs';

function Problems({ title, problems }: { title: string; problems: Problem[] }) {
  const setDialog = useUi((s) => s.setDialog);
  if (problems.length === 0) return null;
  return (
    <section>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1 grid gap-1.5">
        {problems.map(({ id, level, message, itemId }) => {
          const Icon = level === 'error' ? CircleAlert : TriangleAlert;
          return (
            <li key={`${id}-${itemId}-${message}`} className="flex gap-2.5">
              <Icon
                size={16}
                aria-hidden
                className={`mt-0.5 shrink-0 ${level === 'error' ? 'text-[var(--problem)]' : 'text-muted'}`}
              />
              <span className="mr-auto min-w-0 break-words">{message}</span>
              {itemId && (
                <button
                  type="button"
                  className={`${linkButton} shrink-0 self-start`}
                  aria-label={`Show: ${message}`}
                  onClick={() => {
                    setDialog(null);
                    // After the dialog has closed and given focus back.
                    setTimeout(() => goTo(itemId));
                  }}
                >
                  Show
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Checks the project, lists the files and downloads them as a ZIP. */
export function ExportProject() {
  const project = useProject((s) => s.project);
  const { files, problems } = useMemo(() => compile(project), [project]);
  const errors = problems.filter((problem) => problem.level === 'error');
  const others = problems.filter((problem) => problem.level !== 'error');
  if (files.length === 0 && errors.length === 0) {
    return <p>There is nothing to export yet. Add an agent to the canvas first.</p>;
  }
  return (
    <>
      <div className="-mr-3 grid max-h-[52vh] gap-5 overflow-y-auto pr-3">
        <Problems title="Fix these first" problems={errors} />
        <Problems title="Good to know" problems={others} />
        {files.length > 0 && (
          <section>
            <h3 className="font-semibold">{files.length} files</h3>
            <ul className="mt-1 grid gap-0.5 font-mono text-[13px] text-muted">
              {files.map(({ path }) => (
                <li key={path} className="break-all">
                  {path}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <p className="mt-5 rounded-xl bg-raised px-4 py-3">
        <strong>Make your changes here, not at work.</strong> AgentLoom cannot read files back yet,
        so anything you edit at work is lost the next time you export.
      </p>
      {files.length > 0 && (
        <p className="mt-3 text-muted">
          Extract the ZIP into an empty folder first, then follow AGENT-RUN-GUIDE.md.
        </p>
      )}
      <button
        type="button"
        className={`${primary} mt-4 flex items-center gap-2 disabled:opacity-45`}
        disabled={files.length === 0}
        onClick={() => downloadZip(project, files)}
      >
        <Download size={16} aria-hidden /> Download ZIP
      </button>
    </>
  );
}
