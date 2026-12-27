import { Handle, type NodeProps, Position } from '@xyflow/react';
import { memo } from 'react';
import { mainFlow } from '@/core/edit/flow';
import { groupIdOf, membersOf } from '@/core/edit/groups';
import { useShown } from '@/state/project';
import { useWalkView, walkLook } from '@/state/walk';
import { useNodeProblems, walkLooks } from './CanvasNode';
import { describeItem } from './describe';
import { FoldedGroupNode, GroupNode, NodeProblems } from './nodes/Nodes';

/** An open group is a frame behind its steps. A collapsed one is a card with their lines. */
export const GroupCanvasNode = memo(function GroupCanvasNode({ id, selected }: NodeProps) {
  const project = useShown((shown) => shown);
  const group = mainFlow(project).groups.find((item) => item.id === groupIdOf(id));
  const item = describeItem(project, id);
  const problems = useNodeProblems(id);
  const isWalk = useWalkView() !== null;
  if (!group || !item) return null;
  const steps = membersOf(mainFlow(project), group.id).map((step) => step.id);
  const walk = isWalk && group.collapsed && walkLook(project, steps);
  const look = walk ? walkLooks[walk] : selected ? 'selected' : 'normal';
  if (!group.collapsed) return <GroupNode title={group.title} look={look} />;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <NodeProblems.Provider value={problems}>
        <FoldedGroupNode title={item.title} steps={item.preview} look={look} />
      </NodeProblems.Provider>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
});
