import { nanoid } from 'nanoid';
import { temporal } from 'zundo';
import { create } from 'zustand';
import * as clips from '@/core/edit/clip';
import * as fields from '@/core/edit/fields';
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
let typingAs: string | null = null;

/** One call is one undo step, except that typing in one field counts as a single step. */
function commit(project: Project, field: string | null = typingAs) {
  if (project === currentProject()) return;
  const sameField = field !== null && field === typingIn;
  if (sameField) history().pause();
  useProject.setState({ project });
  if (sameField) history().resume();
  typingIn = field;
}

/** Counts the changes made by `action` as typing in one field. */
export function typing(field: string, action: () => void) {
  typingAs = field;
  try {
    action();
  } finally {
    typingAs = null;
  }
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

export const addStep = (source: items.StepSource, place: items.Place) =>
  editAndGet(items.addStep(currentProject(), source, place, newId));
export const placeInstruction = (id: string | undefined, at: flows.XY) =>
  editAndGet(items.placeInstruction(currentProject(), id, at, newId));
export const attach = (agentId: string, source: items.Source) =>
  commit(items.attach(currentProject(), agentId, source, newId));
export const connect = (from: string, to: string, exitId?: string) =>
  commit(flows.connect(currentProject(), from, to, newId, exitId));
/** Takes away one line. A branch keeps its name and condition. */
export const disconnect = (edgeId: string) => commit(items.remove(currentProject(), [], [edgeId]));
export const addBranch = (nodeId: string) =>
  commit(flows.addBranch(currentProject(), nodeId, newId));
export const detach = edit(items.detach);
export const remove = edit(items.remove);
export const deleteItem = edit(items.deleteItem);
export const removeBranch = edit(flows.removeBranch);
export const changeExit = edit(flows.changeExit);
export const move = edit(flows.withPositions);

export const rename = (id: string, name: string) =>
  commit(items.rename(currentProject(), id, name), `name:${id}`);
export const renameProject = (name: string) =>
  commit(items.renameProject(currentProject(), name), 'project');

/** Typing in one field is one undo step. */
export const setField = (at: fields.At, field: string, text: string) =>
  commit(fields.setField(currentProject(), at, field, text), `${at.list}:${at.id}:${field}`);
export const update = edit(fields.update) as <L extends fields.At['list']>(
  at: fields.At<L>,
  change: Parameters<typeof fields.update<L>>[2],
) => void;
export const setTool = edit(fields.setTool);
export const setServerTools = edit(fields.setServerTools);
export const moveUp = edit(fields.moveUp);
export const changeScope = edit(fields.changeScope);
export const setTarget = edit(fields.setTarget);
export const setMode = edit(fields.setMode);
export const setStrength = edit(fields.setStrength);
export const askAtEveryGate = edit(fields.askAtEveryGate);
/** Returns the ID of the new command. */
export const savePrompt = (stepId: string) =>
  editAndGet(fields.savePrompt(currentProject(), stepId, newId));

/** Returns the IDs of the new steps and cards. */
export function paste(clip: Project, offset: flows.XY) {
  const { project, ids } = clips.paste(currentProject(), clip, offset, newId);
  commit(project);
  return ids;
}
