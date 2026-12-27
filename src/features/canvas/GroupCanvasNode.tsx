import { Handle, type NodeProps, Position } from '@xyflow/react';
import { memo } from 'react';
import { mainFlow } from '@/core/edit/flow';
import { groupIdOf } from '@/core/edit/groups';
import { useShown } from '@/state/project';
import { describeItem } from './describe';
import { FoldedGroupNode, GroupNode } from './nodes/Nodes';

/** An open group is a frame behind its steps. A collapsed one is a card with their lines. */
export const GroupCanvasNode = memo(function GroupCanvasNode({ id, selected }: NodeProps) {
  const project = useShown((shown) => shown);
  const group = mainFlow(project).groups.find((item) => item.id === groupIdOf(id));
  const item = describeItem(project, id);
  if (!group || !item) return null;
  const look = selected ? 'selected' : 'normal';
  if (!group.collapsed) return <GroupNode title={group.title} look={look} />;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <FoldedGroupNode title={item.title} steps={item.preview} look={look} />
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
});
