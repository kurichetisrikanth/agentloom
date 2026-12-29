import { ArrowLeft, Download, FileCode2, FolderOpen, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CopyButton } from '@/components/CopyButton';
import { newServers } from '@/core/targets/copilot-harness/mcp';
import { paths } from '@/core/targets/copilot-harness/paths';
import { useCompiled } from '@/state/compiled';
import { setTarget, useProject } from '@/state/project';
import { downloadZip, projectFile } from '@/storage/files';
import { canPickFolder } from '@/storage/folder';
import { linkButton, Switch } from '../inspector/fields';
import { ProblemSection } from '../problems/ProblemList';
import { primary, secondary } from '../projects/ProjectDialogs';
import { FolderExport, MergeHelp, RunPanel, ScriptExport, scroll } from './ways';

type Page = 'files' | 'folder' | 'script' | 'merge' | 'run';
const titles: Record<Exclude<Page, 'files'>, string> = {
  folder: 'Write into a folder',
  script: 'Setup script',
  merge: 'Add to copilot-instructions.md',
  run: 'Run it at work',
};

/** Checks the project, lists the files, and offers every way to take them to work. */
export function ExportProject() {
  const project = useProject((s) => s.project);
  const { files, problems, steps } = useCompiled();
  const [page, setPage] = useState<Page>('files');
  const [message, setMessage] = useState('');
  const [withProject, setWithProject] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page starts at its title
  useEffect(() => top.current?.focus(), [page]);
  const all = useMemo(
    () => (withProject && files.length > 0 ? [...files, projectFile(project)] : files),
    [withProject, files, project],
  );
  const errors = problems.filter((problem) => problem.level === 'error');
  const toFillIn = problems.filter((problem) => problem.id === 'V13');
  const others = problems.filter((problem) => problem.level !== 'error' && problem.id !== 'V13');
  if (files.length === 0 && errors.length === 0) {
    return <p>There is nothing to export yet. Add an agent to the canvas first.</p>;
  }

  const finish = (text: string) => {
    setMessage(text);
    setPage('run');
  };
  const block = files.find((file) => file.path === paths.merge)?.content;
  if (page !== 'files') {
    return (
      <>
        <div className="mb-3 flex items-center gap-3">
          <button type="button" className={secondary} onClick={() => setPage('files')}>
            <ArrowLeft size={15} aria-hidden /> Back
          </button>
          <h3 ref={top} tabIndex={-1} className="font-semibold outline-none">
            {titles[page]}
          </h3>
        </div>
        {page === 'folder' && <FolderExport files={all} onDone={finish} />}
        {page === 'script' && <ScriptExport files={all} />}
        {page === 'merge' && block && <MergeHelp block={block} />}
        {page === 'run' && <RunPanel steps={steps} message={message} />}
      </>
    );
  }

  const isBlocked = files.length === 0;
  const way = `${secondary} disabled:opacity-45`;
  return (
    <>
      <div className={scroll}>
        <ProblemSection title="Fix these first" problems={errors} />
        <ProblemSection title="Placeholders still to fill in" problems={toFillIn} />
        <ProblemSection title="Good to know" problems={others} />
        {!isBlocked && (
          <section>
            <h3 className="font-semibold">{all.length} files</h3>
            <ul className="mt-1 grid font-mono text-label text-muted">
              {all.map(({ path, content }) => (
                <li key={path} className="flex items-center gap-2">
                  <span className="mr-auto min-w-0 break-all">{path}</span>
                  <CopyButton small label={`Copy ${path}`} text={content} />
                </li>
              ))}
            </ul>
            {block && (
              <p className="mt-2">
                Your whole-project instructions have to be added to a file you may already have.{' '}
                <button type="button" className={linkButton} onClick={() => setPage('merge')}>
                  Help me merge them
                </button>
              </p>
            )}
          </section>
        )}
        <section className="grid gap-3">
          <h3 className="font-semibold">Options</h3>
          {newServers(project).length > 0 && (
            <Switch
              label={`Include ${paths.mcp}`}
              about="Settings for MCP servers that are not set up at work. JSON, not Markdown."
              checked={project.target.includeMcpJson}
              onChange={(on) => setTarget({ includeMcpJson: on })}
            />
          )}
          <Switch
            label="Include the project file"
            about="To open this project in AgentLoom again. JSON, not Markdown. Copilot does not use it."
            checked={withProject}
            onChange={setWithProject}
          />
        </section>
        <p className="rounded-control bg-raised px-4 py-3">
          <strong>Changed something at work?</strong> Import those files before you export again, or
          the next export replaces your change. It works best with the project file included.
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={`${primary} flex items-center gap-2 disabled:opacity-45`}
          disabled={isBlocked}
          onClick={() => {
            downloadZip(project, all);
            finish(
              `ZIP downloaded. Extract it into an empty folder first, then follow ${paths.runGuide}.`,
            );
          }}
        >
          <Download size={16} aria-hidden /> Download ZIP
        </button>
        {canPickFolder() && (
          <button
            type="button"
            className={way}
            disabled={isBlocked}
            onClick={() => setPage('folder')}
          >
            <FolderOpen size={16} aria-hidden /> Write into a folder
          </button>
        )}
        <button
          type="button"
          className={way}
          disabled={isBlocked}
          onClick={() => setPage('script')}
        >
          <FileCode2 size={16} aria-hidden /> Setup script
        </button>
        <button
          type="button"
          className={`${way} ml-auto bg-transparent`}
          disabled={isBlocked}
          onClick={() => finish('')}
        >
          <Play size={15} aria-hidden /> How to run it
        </button>
      </div>
    </>
  );
}
