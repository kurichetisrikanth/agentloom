import { nanoid } from 'nanoid';
import { temporal } from 'zundo';
import { create } from 'zustand';
import * as clips from '@/core/edit/clip';
import * as flows from '@/core/edit/flow';
import * as items from '@/core/edit/items';
import type { Project } from '@/core/model/project';

type Document = { project: Project };

/** The open project. Change it only through the actions below, so undo and autosave always work. */
export const useProject = create<Document>()(
  temporal(() => ({ project: items.newProject(nanoid()) }), {
    limit: 200,
    equality: (a, b) => a.project === b.project,
  }),
);

export const currentProject = () => useProject.getState().project;
const history = () => useProject.temporal.getState();

let typingIn: string | null = null;

/** One call is one undo step, except that typing in one field counts as a single step. */
function commit(project: Project, field: string | null = null) {
  if (project === currentProject()) return;
  const sameField = field !== null && field === typingIn;
  if (sameField) history().pause();
  useProject.setState({ project });
  if (sameField) history().resume();
  typingIn = field;
}

/** Call when a field loses focus, so typing in it again is a new undo step. */
export const endTyping = () => {
  typingIn = null;
};

export function undo() {
  typingIn = null;
  history().undo();
}
export function redo() {
  typingIn = null;
  history().redo();
}

/** Replaces the whole document and forgets the undo history. */
export function openProject(project: Project) {
  typingIn = null;
  useProject.setState({ project });
  history().clear();
}

export const startNewProject = () => openProject(items.newProject(nanoid()));

const edit =
  <Args extends unknown[]>(change: (project: Project, ...args: Args) => Project) =>
  (...args: Args) =>
    commit(change(currentProject(), ...args));

const newId = () => nanoid(10);

function editAndGet(result: items.Edited) {
  commit(result.project);
  return result.id;
}

export const addStep = (source: items.Source & { kind: items.StepKind }, place: items.Place) =>
  editAndGet(items.addStep(currentProject(), source, place, newId));
export const placeInstruction = (id: string | undefined, at: flows.XY) =>
  editAndGet(items.placeInstruction(currentProject(), id, at, newId));
export const attach = (agentId: string, source: items.Source) =>
  commit(items.attach(currentProject(), agentId, source, newId));
export const connect = (from: string, to: string) =>
  commit(flows.connect(currentProject(), from, to, newId));
export const detach = edit(items.detach);
export const remove = edit(items.remove);
export const deleteItem = edit(items.deleteItem);
export const move = edit(flows.withPositions);

export const rename = (id: string, name: string) =>
  commit(items.rename(currentProject(), id, name), `name:${id}`);
export const renameProject = (name: string) =>
  commit(items.renameProject(currentProject(), name), 'project');

/** Returns the IDs of the new steps and cards. */
export function paste(clip: Project, offset: flows.XY) {
  const { project, ids } = clips.paste(currentProject(), clip, offset, newId);
  commit(project);
  return ids;
}
