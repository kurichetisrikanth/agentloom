import type { ReactNode } from 'react';
import { useUi } from '@/state/ui';
import {
  AgentNode,
  AskNode,
  CompactNode,
  DecisionNode,
  EndpointNode,
  FoldedGroupNode,
  GateNode,
  GroupNode,
  type NodeLook,
  SubflowNode,
} from '../canvas/nodes/Nodes';
import { Wire } from '../canvas/Wire';

const looks: [NodeLook, string][] = [
  ['normal', 'Normal'],
  ['hover', 'Hover'],
  ['selected', 'Selected'],
  ['drop', 'Drop target'],
  ['dimmed', 'Dimmed'],
  ['problem', 'Problem'],
];

const rows = (...names: string[]) => names.map((name) => ({ id: name, name }));

const nodes: [string, (look: NodeLook) => ReactNode][] = [
  [
    'Agent',
    (look) => (
      <AgentNode
        look={look}
        name="Implementer"
        description="Makes the change and adds tests"
        attached={[
          { kind: 'instruction', label: 'Coding style' },
          { kind: 'skill', label: 'Write tests' },
          { kind: 'mcp', label: 'Issue tracker' },
        ]}
      />
    ),
  ],
  [
    'Instruction',
    (look) => (
      <CompactNode
        look={look}
        kind="instruction"
        title="Coding style"
        preview="Use small functions"
      />
    ),
  ],
  [
    'Prompt',
    (look) => (
      <CompactNode look={look} kind="prompt" title="Summarise" preview="Summarise {{ticket}}" />
    ),
  ],
  [
    'Skill',
    (look) => (
      <CompactNode look={look} kind="skill" title="Write tests" preview="How we test features" />
    ),
  ],
  [
    'MCP tool',
    (look) => <CompactNode look={look} kind="mcp" title="Issue tracker" preview="get_issue" />,
  ],
  [
    'Decision',
    (look) => <DecisionNode look={look} question="Tests pass?" exits={rows('Yes', 'No')} />,
  ],
  ['Ask user', (look) => <AskNode look={look} question="Which area?" exits={rows('API', 'UI')} />],
  ['Gate, Strict', (look) => <GateNode look={look} title="Approve the plan" strength="strict" />],
  ['Gate, Ask', (look) => <GateNode look={look} title="Approve the plan" strength="ask" />],
  ['Sub-flow', (look) => <SubflowNode look={look} name="Code review" steps="4 steps" />],
  ['Group', (look) => <GroupNode look={look} title="Planning" />],
  ['Collapsed group', (look) => <FoldedGroupNode look={look} title="Planning" steps="3 steps" />],
  ['Start', (look) => <EndpointNode look={look} type="start" />],
  ['End', (look) => <EndpointNode look={look} type="end" />],
];

export function Gallery() {
  const setTheme = useUi((s) => s.setTheme);
  return (
    <div className="h-full overflow-auto">
      <header className="sticky top-0 left-0 z-10 flex w-screen items-center gap-6 border-b border-line bg-surface px-6 py-3">
        <a href="#/" className="underline underline-offset-4">
          Back to the canvas
        </a>
        <h1 className="text-heading font-semibold">Node gallery</h1>
        <div className="ml-auto flex gap-4">
          <button
            type="button"
            className="underline underline-offset-4"
            onClick={() => setTheme('light')}
          >
            Light
          </button>
          <button
            type="button"
            className="underline underline-offset-4"
            onClick={() => setTheme('dark')}
          >
            Dark
          </button>
        </div>
      </header>
      <main className="w-max p-6">
        <table className="border-separate border-spacing-x-10 border-spacing-y-7">
          <thead>
            <tr className="text-left text-muted">
              <th scope="col">Type</th>
              {looks.map(([look, label]) => (
                <th key={look} scope="col" className="font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {nodes.map(([name, render]) => (
              <tr key={name}>
                <th scope="row" className="text-left font-semibold whitespace-nowrap">
                  {name}
                </th>
                {looks.map(([look]) => (
                  <td key={look}>
                    <div className="isolate">{render(look)}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <h2 className="mt-8 mb-4 text-heading font-semibold">Lines</h2>
        <svg
          width="900"
          height="110"
          role="img"
          aria-label="Line styles: normal, selected and retry"
        >
          <Wire d="M10 30C130 30 130 60 250 60" x1={10} x2={250} from="agent" to="decision" />
          <Wire d="M310 45H550" x1={310} x2={550} from="agent" to="gate" look="selected" />
          <Wire d="M610 45H850" x1={610} x2={850} from="decision" to="agent" look="retry" />
          <g fill="var(--muted)" fontSize="13" textAnchor="middle">
            <text x="130" y="98">
              Normal
            </text>
            <text x="430" y="98">
              Selected
            </text>
            <text x="730" y="98">
              Retry
            </text>
          </g>
        </svg>
      </main>
    </div>
  );
}
