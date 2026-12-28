import { GAP, widthOf } from '../edit/flow.ts';
import type { Agent, Flow, FlowEdge, FlowNode, Project, Skill } from '../model/project.ts';

export type Template = {
  id: string;
  name: string;
  /** What it does, in one or two sentences. */
  about: string;
  /** When to choose it, or what to change first. */
  hint: string;
  project: Project;
};

type Step = FlowNode & { column: number; row?: number };
type Parts = Pick<Flow, 'description' | 'mode'> &
  Partial<Pick<Flow, 'argumentHint' | 'intro'>> & {
    agents: (Omit<Agent, 'id' | 'instructionIds' | 'skillIds' | 'mcp'> &
      Partial<Pick<Agent, 'instructionIds' | 'skillIds'>>)[];
    instructions?: Project['instructions'];
    skills?: Skill[];
    steps: Step[];
    lines: Omit<FlowEdge, 'id'>[];
    /** Where End is. After the last column when left out. */
    end?: { column: number; row: number };
  };

/** A line to the next step. */
export const next = (from: string, to: string) => ({ from, to, kind: 'next' as const });
/** A gate that goes on when approved, and back at most 3 times when not. */
export const decide = (gate: string, approved: string, rejected: string) => [
  { from: gate, to: approved, kind: 'approved' as const },
  { from: gate, to: rejected, kind: 'rejected' as const, maxAttempts: 3 },
];

/** Space for the widest step, so that the steps of one column line up. */
const COLUMN = widthOf('agent') + GAP;
const ROW = 190;

export function template(
  id: string,
  name: string,
  texts: Pick<Template, 'about' | 'hint'>,
  parts: Parts,
): Template {
  const { agents, instructions = [], skills = [], steps, lines, end, ...flow } = parts;
  const all: Step[] = [
    { id: 'start', type: 'start', column: 0 },
    ...steps,
    {
      id: 'end',
      type: 'end',
      ...(end ?? { column: Math.max(...steps.map(({ column }) => column)) + 1 }),
    },
  ];
  return {
    id,
    name,
    ...texts,
    project: {
      schemaVersion: 1,
      id: `template-${id}`,
      name,
      target: {
        profile: 'copilot-harness',
        handoff: 'manual',
        allowedModels: [],
        includeMcpJson: false,
      },
      agents: agents.map((agent) => ({
        instructionIds: [],
        skillIds: [],
        mcp: [],
        ...agent,
        id: agent.slug,
      })),
      instructions,
      skills,
      mcpServers: [],
      flows: [
        {
          id: 'main',
          slug: id,
          name,
          ...flow,
          nodes: all.map(({ column: _, row: __, ...node }) => node as FlowNode),
          edges: lines.map((line, i) => ({ id: `line-${i + 1}`, ...line })),
          groups: [],
        },
      ],
      view: {
        positions: Object.fromEntries(
          all.map(({ id: step, column, row = 0 }) => [step, { x: column * COLUMN, y: row * ROW }]),
        ),
      },
    },
  };
}
