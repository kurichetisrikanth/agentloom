import { cardId, mainFlow, positionsOf } from '../edit/flow.ts';
import { itemOf } from '../edit/items.ts';
import type { Flow, FlowNode, Project } from '../model/project.ts';

export type Mark = 'new' | 'changed' | 'removed';
export type Marked = {
  /** The project after the changes, with the removed steps still in their old places. */
  project: Project;
  /** By the ID on the canvas. */
  marks: Map<string, Mark>;
  /** Lines that are new or lead somewhere else. */
  lines: Set<string>;
};

/** Everything that a step shows or uses, as text to compare. */
function contentOf(project: Project, node: FlowNode): string {
  const { groupId: _, ...own } = node;
  const id = itemOf(node);
  const agent = node.type === 'agent' && project.agents.find((item) => item.id === id);
  const uses = agent
    ? [
        ...agent.instructionIds.map((ref) => project.instructions.find((item) => item.id === ref)),
        ...agent.skillIds.map((ref) => project.skills.find((item) => item.id === ref)),
      ]
    : [
        project.skills.find((item) => node.type === 'skill' && item.id === id),
        project.mcpServers.find((item) => node.type === 'mcp' && item.id === id),
      ];
  return JSON.stringify([own, agent, uses]);
}

const aboutFlow = ({ nodes: _, edges: __, groups: ___, ...rest }: Flow) => JSON.stringify(rest);
const union = <T extends { id: string }>(now: T[], old: T[]) => [
  ...now,
  ...old.filter((item) => !now.some(({ id }) => id === item.id)),
];

/** What is different on the canvas between two states of the first workflow. */
export function markChanges(before: Project, after: Project): Marked {
  const [old, now] = [mainFlow(before), mainFlow(after)];
  const marks = new Map<string, Mark>();
  for (const node of now.nodes) {
    const was = old.nodes.find((item) => item.id === node.id);
    if (!was) marks.set(node.id, 'new');
    else if (contentOf(before, was) !== contentOf(after, node)) marks.set(node.id, 'changed');
    else if (node.type === 'start' && aboutFlow(old) !== aboutFlow(now)) {
      marks.set(node.id, 'changed');
    }
  }
  const gone = old.nodes.filter((node) => !now.nodes.some(({ id }) => id === node.id));
  for (const { id } of gone) marks.set(id, 'removed');

  const isCard = ({ scope }: Project['instructions'][number]) => scope.type !== 'attached';
  for (const item of after.instructions.filter(isCard)) {
    const was = before.instructions.find(({ id }) => id === item.id);
    if (!was || !isCard(was)) marks.set(cardId(item.id), 'new');
    else if (JSON.stringify(was) !== JSON.stringify(item)) marks.set(cardId(item.id), 'changed');
  }
  const goneCards = before.instructions.filter(
    (item) =>
      isCard(item) && !after.instructions.some((entry) => entry.id === item.id && isCard(entry)),
  );
  for (const { id } of goneCards) marks.set(cardId(id), 'removed');

  const lines = new Set(
    now.edges
      .filter((edge) => {
        const was = old.edges.find((item) => item.id === edge.id);
        return edge.to && (was?.to !== edge.to || was.from !== edge.from);
      })
      .map((edge) => edge.id),
  );
  return {
    project: {
      ...after,
      agents: union(after.agents, before.agents),
      instructions: [
        ...after.instructions.filter(({ id }) => !goneCards.some((item) => item.id === id)),
        ...goneCards,
      ],
      skills: union(after.skills, before.skills),
      mcpServers: union(after.mcpServers, before.mcpServers),
      flows: [
        {
          ...now,
          // Every step is shown, also those of a collapsed group.
          nodes: [...now.nodes, ...gone].map((node) => {
            const { groupId: _, ...rest } = node;
            return rest as FlowNode;
          }),
          groups: [],
        },
        ...after.flows.slice(1),
      ],
      view: { positions: { ...positionsOf(before), ...positionsOf(after) } },
    },
    marks,
    lines,
  };
}
