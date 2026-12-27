import { nanoid } from 'nanoid';
import { create } from 'zustand';
import type { Project } from '@/core/model/project';
import { deleteProject, listProjects, loadProject, saveProject } from '@/storage/db';
import { currentProject, openProject, startNewProject, useProject } from './project';

export type SaveStatus = 'new' | 'saving' | 'saved' | 'conflict' | 'failed';
type SaveState = {
  status: SaveStatus;
  /** False until the last project has been read, so nothing is drawn or saved too early. */
  ready: boolean;
  /** Why the last project could not be opened. */
  loadErrors: string[];
};
export const useSave = create<SaveState>()(() => ({ status: 'new', ready: false, loadErrors: [] }));

const DELAY = 200;
const LAST = 'agentloom-last-project';
let revision = 0;
let stored: Project | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> = Promise.resolve();

function remember(id: string) {
  // Each tab returns to its own project. A new tab starts with the most recent one.
  sessionStorage.setItem(LAST, id);
  localStorage.setItem(LAST, id);
}

async function write() {
  const project = currentProject();
  if (useSave.getState().status === 'conflict') return;
  if (project === stored) {
    useSave.setState({ status: revision === 0 ? 'new' : 'saved' });
    return;
  }
  try {
    const next = await saveProject(project, revision);
    if (next === null) {
      useSave.setState({ status: 'conflict' });
      return;
    }
    revision = next;
    stored = project;
    remember(project.id);
    useSave.setState({ status: currentProject() === project ? 'saved' : 'saving' });
  } catch (error) {
    console.error('Saving failed', error);
    useSave.setState({ status: 'failed' });
  }
}

/** Saves now. Writes run one after another, so an older one can never replace a newer one. */
export function saveNow() {
  clearTimeout(timer);
  running = running.then(write);
  return running;
}

/** Makes sure nothing is lost before another project takes the place of this one. */
async function settle() {
  if (useSave.getState().status === 'conflict') await keepAsCopy();
  else await saveNow();
  if (useSave.getState().status === 'failed') {
    throw new Error('This project could not be saved. Download it first, so nothing is lost.');
  }
}

/** Opens a document that is already stored, or a new one that is not. */
function show(project: Project, atRevision: number) {
  clearTimeout(timer);
  revision = atRevision;
  stored = project;
  openProject(project);
  useSave.setState({ status: atRevision === 0 ? 'new' : 'saved', loadErrors: [] });
  if (atRevision > 0) remember(project.id);
}

/** Returns why it could not be opened, or an empty list. */
export async function openStored(id: string): Promise<string[]> {
  await settle();
  const found = await loadProject(id);
  if (!found) return ['This project no longer exists.'];
  if (!found.result.ok) return found.result.errors;
  show(found.result.project, found.revision);
  return [];
}

export async function openNew() {
  await settle();
  startNewProject();
  show(currentProject(), 0);
}

export async function existsStored(id: string) {
  return (await listProjects()).some((project) => project.id === id);
}

/** Opens a project from a file. With `replace` it takes the place of the stored one. */
export async function openFromFile(project: Project, conflict: 'replace' | 'copy' | 'none') {
  await settle();
  const found = conflict === 'replace' ? await loadProject(project.id) : null;
  show(conflict === 'copy' ? { ...project, id: nanoid() } : project, found?.revision ?? 0);
  stored = null;
  await saveNow();
}

export async function deleteStored(id: string) {
  const isOpen = id === currentProject().id;
  if (isOpen) {
    // Otherwise a waiting save would bring it back.
    clearTimeout(timer);
    stored = currentProject();
    await running;
  }
  await deleteProject(id);
  if (isOpen) {
    startNewProject();
    show(currentProject(), 0);
  }
}

/** After another tab changed the same project: keep this version as a separate project. */
export async function keepAsCopy() {
  const project = currentProject();
  show({ ...project, id: nanoid(), name: `${project.name} (copy)` }, 0);
  stored = null;
  await saveNow();
}

/** After another tab changed the same project: continue with the version from that tab. */
export async function takeOther() {
  stored = currentProject();
  useSave.setState({ status: 'saved' });
  return openStored(currentProject().id);
}

export async function startAutosave() {
  try {
    const last = sessionStorage.getItem(LAST) ?? localStorage.getItem(LAST);
    const found = last ? await loadProject(last) : null;
    if (found?.result.ok) show(found.result.project, found.revision);
    else {
      show(currentProject(), 0);
      if (found && !found.result.ok) useSave.setState({ loadErrors: found.result.errors });
    }
  } catch (error) {
    console.error('Reading saved projects failed', error);
    show(currentProject(), 0);
    useSave.setState({ status: 'failed' });
  }
  // Undo can return to the stored version while a newer one is still being written, so every
  // change schedules a save and `write` decides whether there is anything to do.
  useProject.subscribe(() => {
    if (useSave.getState().status === 'conflict') return;
    useSave.setState({ status: 'saving' });
    clearTimeout(timer);
    timer = setTimeout(saveNow, DELAY);
  });
  window.addEventListener('pagehide', saveNow);
  window.addEventListener('beforeunload', (event) => {
    if (['conflict', 'failed'].includes(useSave.getState().status)) event.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
  });
  useSave.setState({ ready: true });
}
