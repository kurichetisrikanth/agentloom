import { nanoid } from 'nanoid';
import { temporal } from 'zundo';
import { create } from 'zustand';
import * as clips from '@/core/edit/clip';
import * as fields from '@/core/edit/fields';
import { applyFix } from '@/core/edit/fixes';
import * as flows from '@/core/edit/flow';
import * as groups from '@/core/edit/groups';
import * as items from '@/core/edit/items';
import { unpack } from '@/core/edit/shelf';
import type { Project } from '@/core/model/project';
import type { FixName } from '@/core/problems';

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

/** The sub-flow that is open on the canvas, or null for the main workflow. Never saved. */
export const useOpenFlow = create<{ flowId: string | null }>()(() => ({ flowId: null }));
export const showFlow = (flowId: string | null) => useOpenFlow.setState({ flowId });
export const isInSubflow = () => useOpenFlow.getState().flowId !== null;

let last = { project: currentProject(), flowId: null as string | null, shown: currentProject() };
function withOpenFlow(project: Project, flowId: string | null): Project {
  // The same object every time, so nothing redraws without a change.
  if (last.project !== project || last.flowId !== flowId) {
    last = { project, flowId, shown: flowId ? flows.flowFirst(project, flowId) : project };
  }
  return last.shown;
}

/**
 * The open project with the workflow that is on the canvas in front. Everything on the canvas is
 * drawn from this, and edits to steps start from it.
 */
export const shownProject = () => withOpenFlow(currentProject(), useOpenFlow.getState().flowId);
export function useShown<T>(pick: (project: Project) => T): T {
  const flowId = useOpenFlow((s) => s.flowId);
  return useProject((s) => pick(withOpenFlow(s.project, flowId)));
}

// Undo and delete can take away the sub-flow that is open.
useProject.subscribe(({ project }) => {
  const { flowId } = useOpenFlow.getState();
  if (flowId && !project.flows.some((flow) => flow.id === flowId)) showFlow(null);
});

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

/** Shows the workflow that undo or redo has changed, so the change is never out of sight. */
function travel(go: () => void) {
  typingIn = null;
  const before = currentProject();
  go();
  const after = currentProject();
  if (before.id !== after.id) return;
  const changed = after.flows.filter((flow) => {
    const old = before.flows.find((item) => item.id === flow.id);
    return old && old !== flow;
  });
  const [flow] = changed;
  if (!flow || changed.includes(flows.mainFlow(shownProject()))) return;
  showFlow(flow === after.flows[0] ? null : flow.id);
}
export const undo = () => travel(() => history().undo());
export const redo = () => travel(() => history().redo());

/** Replaces the whole document and forgets the undo history. */
export function openProject(project: Project) {
  typingIn = null;
  showFlow(null);
  useProject.setState({ project });
  history().clear();
}

/** Takes the open project after files were brought into it, as one undo step. */
export const takeImported = (project: Project) => commit(project);

/** Takes the changes the user has accepted, as one undo step. Starts from the shown project. */
export const takeChanges = (project: Project) => commitShown(project);

export const startNewProject = () => openProject(items.newProject(nanoid()));

/** Commits an edit that was made to the shown project. */
function commitShown(edited: Project, field?: string) {
  if (edited !== shownProject()) commit(flows.inOrderOf(currentProject(), edited), field);
}

/** An edit to the workflow on the canvas, or to items that every workflow shares. */
const edit =
  <Args extends unknown[]>(change: (project: Project, ...args: Args) => Project) =>
  (...args: Args) =>
    commitShown(change(shownProject(), ...args));
/** An edit to the main workflow or to the whole project, whatever is on the canvas. */
const editMain =
  <Args extends unknown[]>(change: (project: Project, ...args: Args) => Project) =>
  (...args: Args) =>
    commit(change(currentProject(), ...args));

const newId = () => nanoid(10);

function editAndGet(result: items.Edited) {
  commitShown(result.project);
  return result.id;
}

export const addStep = (source: items.StepSource, place: items.Place) =>
  editAndGet(items.addStep(shownProject(), source, place, newId));
export const placeInstruction = (id: string | undefined, at: flows.XY) =>
  editAndGet(items.placeInstruction(shownProject(), id, at, newId));
export const attach = (agentId: string, source: items.Source) =>
  commitShown(items.attach(shownProject(), agentId, source, newId));
export const connect = (from: string, to: string, exitId?: string) =>
  commitShown(flows.connect(shownProject(), from, to, newId, exitId));
/** Takes away one line. A branch keeps its name and condition. */
export const disconnect = (edgeId: string) =>
  commitShown(items.remove(shownProject(), [], [edgeId]));
export const addBranch = (nodeId: string) =>
  commitShown(flows.addBranch(shownProject(), nodeId, newId));
export const detach = edit(items.detach);
export const remove = edit(items.remove);
export const deleteItem = edit(items.deleteItem);
export const removeBranch = edit(flows.removeBranch);
export const changeExit = edit(flows.changeExit);
export const move = edit(groups.move);
/** Returns the ID of the group on the canvas, or nothing if no step can be grouped. */
export const group = (canvasIds: string[]) =>
  editAndGet(groups.group(shownProject(), canvasIds, newId));
export const ungroup = edit(groups.ungroup);
export const changeGroup = edit(groups.changeGroup);
export const renameGroup = (id: string, title: string) =>
  commitShown(groups.changeGroup(shownProject(), id, { title }), `group:${id}`);

export const rename = (id: string, name: string) =>
  commitShown(items.rename(shownProject(), id, name), `name:${id}`);
export const renameProject = (name: string) =>
  commit(items.renameProject(currentProject(), name), 'project');

/** Typing in one field is one undo step. */
export const setField = (at: fields.At, field: string, text: string) =>
  commitShown(fields.setField(shownProject(), at, field, text), `${at.list}:${at.id}:${field}`);
export const update = edit(fields.update) as <L extends fields.At['list']>(
  at: fields.At<L>,
  change: Parameters<typeof fields.update<L>>[2],
) => void;
export const setTool = edit(fields.setTool);
export const dropExtra = edit(fields.dropExtra);
export const setServerTools = edit(fields.setServerTools);
export const moveUp = edit(fields.moveUp);
export const changeScope = edit(fields.changeScope);
export const setTarget = editMain(fields.setTarget);
export const setMode = editMain(fields.setMode);
export const setStrength = edit(fields.setStrength);
export const askAtEveryGate = editMain(fields.askAtEveryGate);
/** Solves a problem. A fix can change any workflow, so it starts from the whole project. */
export const fix = (name: FixName, itemId: string) =>
  commit(applyFix(currentProject(), name, itemId, newId));
/** Returns the ID of the new command. */
export const savePrompt = (stepId: string) =>
  editAndGet(fields.savePrompt(shownProject(), stepId, newId));

/** Adds an item of the personal library. Returns its ID here, or null if it cannot be read. */
export function takeFromShelf(packed: unknown, id: string) {
  const result = unpack(currentProject(), packed, id, newId);
  if (!result) return null;
  commit(result.project);
  return result.id;
}

/** Returns the IDs of the new steps and cards. */
export function paste(clip: Project, offset: flows.XY) {
  const { project, ids } = clips.paste(shownProject(), clip, offset, newId);
  commitShown(project);
  return ids;
}
