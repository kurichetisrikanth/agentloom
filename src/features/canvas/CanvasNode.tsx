import {
  Handle,
  type NodeProps,
  Position,
  useConnection,
  useUpdateNodeInternals,
} from '@xyflow/react';
import { Plus } from 'lucide-react';
import { type DragEvent, memo, useEffect } from 'react';
import { cardId, connectProblem, instructionIdOf, mainFlow } from '@/core/edit/flow';
import { exitName, exitsOf, isBranching } from '@/core/model/graph';
import type { Project } from '@/core/model/project';
import { type Dragged, select, useCanvas } from '@/state/canvas';
import { useCompiled } from '@/state/compiled';
import { shownProject, useShown } from '@/state/project';
import { isWalking, useWalkView, walkLook } from '@/state/walk';
import { problemsAt, summaryOf } from '../problems/where';
import { openAttach } from './commands';
import { countOf, type Described, describeItem } from './describe';
import { checkDrop, isSource } from './drop';
import {
  AgentNode,
  AskNode,
  CompactNode,
  DecisionNode,
  EndpointNode,
  GateNode,
  type NodeLook,
  NodeProblems,
  SubflowNode,
} from './nodes/Nodes';

export function startDrag(event: DragEvent, item: Dragged, name: string) {
  event.stopPropagation();
  if (isWalking()) return event.preventDefault();
  event.dataTransfer.effectAllowed = 'copy';
  // Firefox starts a drag only when there is some data.
  event.dataTransfer.setData('text/plain', name);
  // A browser cancels the drag if the page changes while it starts.
  setTimeout(() => useCanvas.setState({ dragged: item, landed: null }));
}

export const walkLooks = { here: 'selected', seen: 'normal', new: 'dimmed' } as const;

/** How the node reacts to what is being dragged over the canvas. */
function useLook(id: string, selected: boolean): NodeLook {
  const walk = useWalkView() && walkLook(shownProject(), [id]);
  const from = useConnection((connection) => connection.fromNode?.id ?? null);
  const exit = useConnection((connection) => connection.fromHandle?.id ?? undefined);
  const drag = useCanvas(({ dragged, over }): NodeLook | null => {
    // Agents and later items attach to nothing, so there is nothing to light up.
    if (!dragged || dragged.kind === 'agent') return null;
    if (dragged.kind !== 'tool' && !isSource(dragged)) return null;
    if (dragged.id && id === cardId(dragged.id)) return null;
    if (!checkDrop(shownProject(), dragged, { type: 'node', id }).ok) return 'dimmed';
    return over?.type === 'node' && over.id === id ? 'over' : 'drop';
  });
  if (walk) return walkLooks[walk];
  if (drag) return drag;
  if (from && from !== id)
    return connectProblem(shownProject(), from, id, exit) ? 'dimmed' : 'drop';
  return selected ? 'selected' : 'normal';
}

/** The badge of a node, or null when nothing is wrong. */
export function useNodeProblems(id: string) {
  const project = useShown((shown) => shown);
  const problems = problemsAt(project, id, useCompiled().problems);
  if (problems.length === 0) return null;
  return {
    summary: summaryOf(problems),
    isError: problems.some(({ level }) => level === 'error'),
    title: problems.map(({ message }) => message).join('\n'),
  };
}

/** The card of a step. With `still` it is only shown, and nothing on it can be used. */
export function Body(p: {
  project: Project;
  id: string;
  item: Described;
  look: NodeLook;
  landed?: string | null;
  still?: boolean;
}) {
  const { project, id, item, look, still } = p;
  const node = mainFlow(project).nodes.find((entry) => entry.id === id);
  const exits = exitsOf(mainFlow(project), id).map((edge) => ({
    id: edge.id,
    name: exitName(edge),
    open: !edge.to,
  }));
  const handle = (exitId: string) => <Handle type="source" position={Position.Right} id={exitId} />;
  switch (item.kind) {
    case 'start':
    case 'end':
      return <EndpointNode type={item.kind} look={look} />;
    case 'agent':
      return (
        <AgentNode
          look={look}
          name={item.title}
          description={item.preview || 'No description yet'}
          attached={item.attached}
          count={countOf(item.attached) || 'Nothing attached'}
          landed={p.landed ?? null}
          {...(!still && {
            onDragItem: (event, { kind, id: itemId, label }) =>
              itemId && startDrag(event, { kind, id: itemId }, label),
          })}
        >
          {!still && (
            <li className="al-slot">
              {/* The same as pressing A, so it does not need its own tab stop. */}
              <button
                type="button"
                tabIndex={-1}
                className="al-attach nodrag nopan"
                aria-label={`Attach to ${item.title}`}
                onClick={(event) => {
                  event.stopPropagation();
                  select([id]);
                  openAttach();
                }}
              >
                <Plus size={13} aria-hidden /> Attach
              </button>
            </li>
          )}
        </AgentNode>
      );
    case 'decision':
      return <DecisionNode question={item.title} exits={exits} handle={handle} look={look} />;
    case 'ask':
      return <AskNode question={item.title} exits={exits} handle={handle} look={look} />;
    case 'gate':
      return (
        <GateNode
          title={item.title}
          strength={node?.type === 'gate' ? node.strength : 'ask'}
          look={look}
        >
          {exits.map((exit, i) => (
            <Handle
              key={exit.id}
              type="source"
              position={Position.Right}
              id={exit.id}
              style={{ top: i === 0 ? '50%' : '86%' }}
              title={exit.name}
            />
          ))}
        </GateNode>
      );
    case 'group':
      return null;
    case 'subflow':
      return <SubflowNode name={item.title} steps={item.preview} look={look} />;
    default: {
      const empty = item.kind === 'prompt' ? 'No text yet' : 'No description yet';
      return (
        <CompactNode
          kind={item.kind}
          title={item.title}
          preview={item.preview || empty}
          look={look}
        />
      );
    }
  }
}

export const CanvasNode = memo(function CanvasNode({ id, selected }: NodeProps) {
  const project = useShown((shown) => shown);
  const look = useLook(id, selected);
  const item = describeItem(project, id);
  const problems = useNodeProblems(id);
  const landed = useCanvas((s) =>
    s.landed && s.landed.agentId === item?.itemId ? s.landed.itemId : null,
  );
  const exits = exitsOf(mainFlow(project), id)
    .map((edge) => edge.id)
    .join();
  const measure = useUpdateNodeInternals();
  // Lines start at the rows, so they are measured again when rows are added, removed or moved.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `exits` is what changes the rows
  useEffect(() => measure(id), [measure, id, exits]);
  if (!item) return null;
  const isStep = !instructionIdOf(id);
  const node = mainFlow(project).nodes.find((entry) => entry.id === id);
  const hasExits = !!node && isBranching(node);
  return (
    <>
      {isStep && item.kind !== 'start' && (
        <Handle type="target" position={Position.Left} isConnectableStart={false} />
      )}
      <NodeProblems.Provider value={problems}>
        <Body project={project} id={id} item={item} look={look} landed={landed} />
      </NodeProblems.Provider>
      {isStep && item.kind !== 'end' && !hasExits && (
        <Handle type="source" position={Position.Right} />
      )}
    </>
  );
});
