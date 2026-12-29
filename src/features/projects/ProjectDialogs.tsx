import { FilePlus2, FolderOpen, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { deleteStored, useSave } from '@/state/autosave';
import { endTyping, renameProject, useProject } from '@/state/project';
import { useUi } from '@/state/ui';
import { listProjects, type ProjectInfo } from '@/storage/db';
import { IconButton } from '../shell/IconButton';
import { createProject, openFile, openProjectById } from './commands';

export const secondary = 'flex h-9 items-center gap-2 rounded-pill bg-raised px-4 font-medium';
export const primary = 'h-9 rounded-pill bg-accent px-4 font-semibold text-on-accent';

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function ProjectList() {
  const openId = useProject((s) => s.project.id);
  const status = useSave((s) => s.status);
  const setDialog = useUi((s) => s.setDialog);
  const [projects, setProjects] = useState<ProjectInfo[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a save or another project changes the list
  useEffect(() => {
    listProjects().then(setProjects, () => setProjects([]));
  }, [openId, status]);

  const close = (then: () => void) => () => {
    setDialog(null);
    then();
  };
  return (
    <>
      <div className="flex gap-2">
        <button type="button" className={secondary} onClick={close(createProject)}>
          <FilePlus2 size={16} aria-hidden /> New project
        </button>
        <button type="button" className={secondary} onClick={close(openFile)}>
          <FolderOpen size={16} aria-hidden /> Open a file
        </button>
      </div>
      {projects?.length === 0 && (
        <p className="mt-4 text-muted">
          No saved projects yet. A project is saved in this browser after its first change.
        </p>
      )}
      <ul className="mt-4 grid max-h-[50vh] gap-1 overflow-y-auto">
        {projects?.map(({ id, name, updatedAt }) => (
          <li key={id} className="flex items-center gap-1 rounded-control hover:bg-raised">
            {asking === id ? (
              <>
                <p className="mr-auto min-w-0 truncate px-3 py-3">Delete {name}?</p>
                <button
                  type="button"
                  className="h-8 rounded-pill px-3 font-medium"
                  onClick={() => setAsking(null)}
                >
                  Keep
                </button>
                <button
                  type="button"
                  className="mr-2 h-8 rounded-pill bg-[var(--problem)] px-3 font-semibold text-[var(--on-problem)]"
                  onClick={async () => {
                    await deleteStored(id);
                    setAsking(null);
                    setProjects(await listProjects());
                  }}
                >
                  Delete
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-current={id === openId}
                  className="min-w-0 flex-1 px-3 py-2 text-left"
                  onClick={close(() => id !== openId && openProjectById(id))}
                >
                  <span className="block truncate font-medium">{name}</span>
                  <span className="block text-note text-muted">
                    {id === openId ? 'Open now' : when.format(updatedAt)}
                  </span>
                </button>
                <IconButton
                  label={`Delete ${name}`}
                  icon={Trash2}
                  className="mr-2"
                  onClick={() => setAsking(id)}
                />
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function RenameProject() {
  const name = useProject((s) => s.project.name);
  const setDialog = useUi((s) => s.setDialog);
  const [text, setText] = useState(name);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        renameProject(text);
        endTyping();
        setDialog(null);
      }}
    >
      <input
        aria-label="Project name"
        value={text}
        maxLength={80}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setText(event.target.value)}
        className="h-10 w-full rounded-control bg-raised px-3 outline-none focus:outline-2 focus:outline-accent"
      />
      <button
        type="submit"
        disabled={!text.trim()}
        className={`${primary} mt-4 disabled:opacity-45`}
      >
        Rename
      </button>
    </form>
  );
}
