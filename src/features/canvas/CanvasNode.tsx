import { Handle, type NodeProps, Position, useConnection } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { type DragEvent, memo } from 'react';
import { cardId, connectProblem, instructionIdOf, mainFlow } from '@/core/edit/flow';
import { type Dragged, select, useCanvas } from '@/state/canvas';
import { currentProject, useProject } from '@/state/project';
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
  SubflowNode,
} from './nodes/Nodes';

export function startDrag(event: DragEvent, item: Dragged, name: string) {
  event.stopPropagation();
  event.dataTransfer.effectAllowed = 'copy';
  // Firefox starts a drag only when there is some data.
  event.dataTransfer.setData('text/plain', name);
  // A browser cancels the drag if the page changes while it starts.
  setTimeout(() => useCanvas.setState({ dragged: item, landed: null }));
}

/** How the node reacts to what is being dragged over the canvas. */
function useLook(id: string, selected: boolean): NodeLook {
  const from = useConnection((connection) => connection.fromNode?.id ?? null);
  const drag = useCanvas(({ dragged, over }): NodeLook | null => {
    // Agents and later items attach to nothing, so there is nothing to light up.
    if (!dragged || dragged.kind === 'agent') return null;
    if (dragged.kind !== 'tool' && !isSource(dragged)) return null;
    if (dragged.id && id === cardId(dragged.id)) return null;
    if (!checkDrop(currentProject(), dragged, { type: 'node', id }).ok) return 'dimmed';
    return over?.type === 'node' && over.id === id ? 'over' : 'drop';
  });
  if (drag) return drag;
  if (from && from !== id) return connectProblem(currentProject(), from, id) ? 'dimmed' : 'drop';
  return selected ? 'selected' : 'normal';
}

function Body({ id, item, look }: { id: string; item: Described; look: NodeLook }) {
  const project = useProject((s) => s.project);
  const landed = useCanvas((s) => (s.landed?.agentId === item.itemId ? s.landed?.itemId : null));
  const node = mainFlow(project).nodes.find((entry) => entry.id === id);
  const branches = mainFlow(project)
    .edges.filter((edge) => edge.from === id)
    .map((edge) => edge.label ?? edge.kind);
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
          landed={landed ?? null}
          onDragItem={(event, { kind, id: itemId, label }) =>
            itemId && startDrag(event, { kind, id: itemId }, label)
          }
        >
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
        </AgentNode>
      );
    case 'decision':
      return <DecisionNode question={item.title} branches={branches} look={look} />;
    case 'ask':
      return <AskNode question={item.title} choices={branches} look={look} />;
    case 'gate':
      return (
        <GateNode
          title={item.title}
          strength={node?.type === 'gate' ? node.strength : 'ask'}
          look={look}
        />
      );
    case 'subflow':
      return <SubflowNode name={item.title} steps={stepsIn(id)} look={look} />;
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

function stepsIn(id: string) {
  const project = currentProject();
  const node = mainFlow(project).nodes.find((entry) => entry.id === id);
  const flow = node?.type === 'subflow' && project.flows.find((entry) => entry.id === node.flowId);
  return flow ? flow.nodes.filter(({ type }) => type !== 'start' && type !== 'end').length : 0;
}

export const CanvasNode = memo(function CanvasNode({ id, selected }: NodeProps) {
  const project = useProject((s) => s.project);
  const look = useLook(id, selected);
  const item = describeItem(project, id);
  if (!item) return null;
  const isStep = !instructionIdOf(id);
  return (
    <>
      {isStep && item.kind !== 'start' && (
        <Handle type="target" position={Position.Left} isConnectableStart={false} />
      )}
      <Body id={id} item={item} look={look} />
      {isStep && item.kind !== 'end' && <Handle type="source" position={Position.Right} />}
    </>
  );
});
