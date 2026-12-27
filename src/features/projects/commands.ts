import { toast } from 'sonner';
import { create } from 'zustand';
import type { Project } from '@/core/model/project';
import { existsStored, openFromFile, openNew, openStored } from '@/state/autosave';
import { currentProject } from '@/state/project';
import { chooseFile, downloadProject, projectFromText, projectToText } from '@/storage/files';

/** A project from a file whose ID is already stored here with other content. */
export const useIncoming = create<{ project: Project | null }>()(() => ({ project: null }));

const failed = (error: unknown) => {
  toast.error(error instanceof Error ? error.message : 'Something went wrong.');
};

const showErrors = (title: string, errors: string[]) => {
  const [first = ''] = errors;
  const more = errors.length > 1 ? ` And ${errors.length - 1} more.` : '';
  toast.error(title, { description: `${first}${more}`, duration: 10_000 });
};

export const createProject = () => openNew().catch(failed);

export async function openProjectById(id: string) {
  try {
    const errors = await openStored(id);
    if (errors.length > 0) showErrors('This project cannot be opened.', errors);
  } catch (error) {
    failed(error);
  }
}

export async function openFile() {
  const text = await chooseFile().catch(() => null);
  if (text === null) return;
  const result = projectFromText(text);
  if (!result.ok) return showErrors('This file cannot be opened.', result.errors);
  const { project } = result;
  try {
    const isOpen = project.id === currentProject().id;
    if (isOpen && projectToText(project) === projectToText(currentProject())) {
      toast('This project is already open.');
    } else if (isOpen || (await existsStored(project.id))) useIncoming.setState({ project });
    else await openFromFile(project, 'none');
  } catch (error) {
    failed(error);
  }
}

export function resolveIncoming(choice: 'replace' | 'copy' | null) {
  const { project } = useIncoming.getState();
  useIncoming.setState({ project: null });
  if (project && choice) openFromFile(project, choice).catch(failed);
}

export const download = () => downloadProject(currentProject());
