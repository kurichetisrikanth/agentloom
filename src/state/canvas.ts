import { create } from 'zustand';
import { type At, find } from '@/core/edit/fields';
import { cardId, mainFlow, positionsOf, type XY } from '@/core/edit/flow';
import { groupCardId, groupIdOf, groupPlace, isHidden } from '@/core/edit/groups';
import type { BuiltInTool, Project } from '@/core/model/project';
import type { ItemKind } from '@/features/items';
import { isInSubflow, shownProject, useOpenFlow, useProject } from './project';

/** An item from the dock, or with an ID one that exists. The ID of a built-in tool is its name. */
export type Dragged = { kind: ItemKind; id?: string } | { kind: 'tool'; id: BuiltInTool };
/** What the pointer is over during a drag. */
export type Over =
  { type: 'canvas' } | { type: 'node'; id: string } | { type: 'edge'; id: string } | null;
/** A small menu for choosing what to add, attach or connect. `at` is in window pixels. */
export type Picker = { at?: XY } & (
  | { type: 'step'; from?: string; edgeId?: string; place?: XY; groupId?: string }
  | { type: 'attach'; agentId: string }
  | { type: 'agent'; instructionId: string }
  | { type: 'connect'; from: string }
);

type CanvasState = {
  nodes: string[];
  edges: string[];
  /** A library item shown in the inspector instead of the selection. */
  item: At | null;
  /** Goes up when the selected node should also get keyboard focus. */
  focusRequest: number;
  dragged: Dragged | null;
  over: Over;
  /** The item that was attached last, so it can settle into place. */
  landed: { agentId: string; itemId: string } | null;
  picker: Picker | null;
};

/** What is selected and being dragged. It is not part of the document, so it is never saved. */
export const useCanvas = create<CanvasState>()(() => ({
  nodes: [],
  edges: [],
  item: null,
  focusRequest: 0,
  dragged: null,
  over: null,
  landed: null,
  picker: null,
}));

export const select = (nodes: string[], edges: string[] = []) =>
  useCanvas.setState({ nodes, edges, item: null });

/** Selects and moves keyboard focus there, for changes made with the keyboard. */
export const selectAndFocus = (id: string) =>
  useCanvas.setState((s) => ({
    nodes: [id],
    edges: [],
    item: null,
    focusRequest: s.focusRequest + 1,
  }));

export const openPicker = (picker: Picker | null) => useCanvas.setState({ picker });

const same = (a: Over, b: Over) => JSON.stringify(a) === JSON.stringify(b);
export function setOver(over: Over) {
  if (!same(over, useCanvas.getState().over)) useCanvas.setState({ over });
}

/**
 * Everything that can be selected: groups, steps that are not in a collapsed group, and in the main
 * workflow the instructions for the whole project.
 */
export function canvasIds(project: Project): string[] {
  const flow = mainFlow(project);
  const cards = isInSubflow()
    ? []
    : project.instructions.filter((item) => item.scope.type !== 'attached');
  return [
    ...flow.groups.map((group) => groupCardId(group.id)),
    ...flow.nodes.filter((node) => !isHidden(flow, node)).map((node) => node.id),
    ...cards.map((item) => cardId(item.id)),
  ];
}

/** Where everything is that can be selected. */
export function placesOf(project: Project): Record<string, XY> {
  const places = positionsOf(project);
  return Object.fromEntries(
    canvasIds(project).flatMap((id): [string, XY][] => {
      const groupId = groupIdOf(id);
      const place = groupId ? groupPlace(project, groupId) : places[id];
      return place ? [[id, place]] : [];
    }),
  );
}

// Undo, redo, delete and opening a sub-flow can take away what is selected.
function dropMissing() {
  const project = shownProject();
  const { nodes, edges, item } = useCanvas.getState();
  if (item && !find(project, item)) useCanvas.setState({ item: null });
  const ids = new Set(canvasIds(project));
  const lines = new Set(mainFlow(project).edges.map((edge) => edge.id));
  if (nodes.every((id) => ids.has(id)) && edges.every((id) => lines.has(id))) return;
  useCanvas.setState({
    nodes: nodes.filter((id) => ids.has(id)),
    edges: edges.filter((id) => lines.has(id)),
  });
}
useProject.subscribe(dropMissing);
useOpenFlow.subscribe(dropMissing);
