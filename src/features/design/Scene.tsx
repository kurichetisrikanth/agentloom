import {
  ChevronDown,
  Copy,
  PanelLeft,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Type,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import type { Direction, DirectionId, ItemKind } from './directions';
import {
  type Attachment,
  dockItems,
  icons,
  implementer,
  kindNames,
  planner,
  type SampleAgent,
} from './sample';

type Point = { x: number; y: number };

/** Node positions, and wire paths that end exactly on each node's port. */
const layouts: Record<
  DirectionId,
  Record<'start' | 'planner' | 'gate' | 'implementer' | 'decision' | 'end', Point> & {
    wires: string[];
    retry: string;
    retryLabel: Point;
    context: Point;
  }
> = {
  schematic: {
    start: { x: 20, y: 264 },
    planner: { x: 116, y: 230 },
    gate: { x: 372, y: 170 },
    implementer: { x: 508, y: 230 },
    decision: { x: 772, y: 230 },
    end: { x: 1048, y: 276 },
    wires: ['M80 280H116', 'M336 280H372', 'M472 280H508', 'M728 280H772', 'M972 292H1048'],
    retry: 'M972 328H1004V580H618V414',
    retryLabel: { x: 811, y: 580 },
    context: { x: 508, y: 186 },
  },
  thread: {
    start: { x: 20, y: 214 },
    planner: { x: 122, y: 170 },
    gate: { x: 384, y: 190 },
    implementer: { x: 522, y: 236 },
    decision: { x: 790, y: 160 },
    end: { x: 1062, y: 160 },
    wires: [
      'M76 232C102 232 98 220 122 220',
      'M342 220C366 220 360 290 384 290',
      'M484 290C506 290 500 286 522 286',
      'M742 286C770 286 762 210 790 210',
      'M990 244C1030 244 1022 178 1062 178',
    ],
    retry: 'M990 286C1070 290 1070 600 950 600H720C650 600 632 560 632 490',
    retryLabel: { x: 835, y: 600 },
    context: { x: 522, y: 190 },
  },
  signal: {
    start: { x: 24, y: 232 },
    planner: { x: 116, y: 222 },
    gate: { x: 376, y: 160 },
    implementer: { x: 504, y: 222 },
    decision: { x: 772, y: 222 },
    end: { x: 1040, y: 232 },
    wires: ['M60 250H1040'],
    retry: 'M872 408V552Q872 576 848 576H638Q614 576 614 552V452',
    retryLabel: { x: 743, y: 576 },
    context: { x: 580, y: 168 },
  },
};

const at = ({ x, y }: Point): CSSProperties => ({ left: x, top: y });
const hue = (kind: ItemKind | 'gate') =>
  ({ '--hue': kind === 'gate' ? 'var(--gateInk)' : `var(--${kind})` }) as CSSProperties;

function Item({ item }: { item: Attachment }) {
  const Icon = icons[item.kind];
  return (
    <li style={hue(item.kind)}>
      <Icon size={14} aria-hidden />
      <span className="item-kind">{kindNames[item.kind]}</span>
      <span className="item-label">{item.label}</span>
    </li>
  );
}

function AgentNode({ agent, pos, on }: { agent: SampleAgent; pos: Point; on?: boolean }) {
  const Icon = icons.agent;
  return (
    <article
      className={`node agent${on ? ' selected' : ''}`}
      style={{ ...at(pos), ...hue('agent') }}
    >
      <div className="node-head">
        <span className="mark">
          <Icon size={20} aria-hidden />
        </span>
        <h3>{agent.name}</h3>
      </div>
      <p>{agent.description}</p>
      <ul>
        {agent.items.map((item) => (
          <Item key={item.label} item={item} />
        ))}
      </ul>
    </article>
  );
}

function Inspector() {
  return (
    <aside className="panel inspector" aria-label="Inspector">
      <h3>Implementer</h3>
      <span className="field-name">What it does</span>
      <div className="field">Makes the change and adds tests</div>
      <span className="field-name">Role</span>
      <div className="field tall">
        Follow the approved plan. Change only the files it names, then run the tests.
      </div>
      <span className="field-name">Attached</span>
      <ul>
        {implementer.items.map((item) => (
          <Item key={item.label} item={item} />
        ))}
      </ul>
      <span className="field-name">Model</span>
      <div className="field">
        Same as chat <ChevronDown size={14} aria-hidden />
      </div>
    </aside>
  );
}

/** A static picture of the app. The controls are drawn, not interactive. */
export function Scene({ direction }: { direction: Direction }) {
  const l = layouts[direction.id];
  const Decision = icons.decision;
  const arrow = `arrow-${direction.id}`;
  return (
    <>
      <svg className="wires" width="1440" height="800" aria-hidden="true">
        <defs>
          <marker
            id={arrow}
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M0 0L8 4L0 8Z" fill="var(--wire)" />
          </marker>
          <marker
            id={`${arrow}-retry`}
            viewBox="0 0 8 8"
            refX="4"
            refY="4"
            markerWidth="16"
            markerHeight="16"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M0 0L8 4L0 8Z" fill="var(--wire)" />
          </marker>
        </defs>
        {[...l.wires, l.retry].map((d) => (
          <g key={d} className={d === l.retry ? 'retry' : undefined}>
            <path
              className="wire"
              d={d}
              markerEnd={`url(#${arrow}${d === l.retry && direction.id !== 'schematic' ? '-retry' : ''})`}
            />
            <path className="strand" d={d} />
          </g>
        ))}
      </svg>
      <div className="wire-label" style={at(l.retryLabel)}>
        No: try again, up to 3 times
      </div>

      <div className="node pill" style={at(l.start)}>
        Start
      </div>
      <AgentNode agent={planner} pos={l.planner} />
      <article className="node gate" style={at(l.gate)}>
        <ShieldCheck size={22} aria-hidden />
        <h3>Approve the plan</h3>
        <span className="strength">Strict</span>
      </article>
      <AgentNode agent={implementer} pos={l.implementer} on />
      <article className="node decision" style={{ ...at(l.decision), ...hue('decision') }}>
        <div className="node-head">
          <span className="mark">
            <Decision size={20} aria-hidden />
          </span>
          <h3>Tests pass?</h3>
        </div>
        <ul>
          <li>Yes</li>
          <li>No</li>
        </ul>
      </article>
      <div className="node pill" style={at(l.end)}>
        End
      </div>

      <div className="panel context" style={at(l.context)}>
        <Type size={15} aria-hidden /> Edit text
        <Copy size={15} aria-hidden />
        <Trash2 size={15} aria-hidden />
      </div>

      <div className="top">
        <div className="panel project">
          Feature delivery <ChevronDown size={14} aria-hidden />
        </div>
        <div className="panel views">
          <span className="on">Design</span>
          <span>Files</span>
          <span>Overview</span>
        </div>
        <div className="export">Export</div>
      </div>
      <div className="panel library">
        <PanelLeft size={18} aria-hidden /> Library
      </div>
      <Inspector />
      <div className="panel dock">
        {dockItems.map(({ kind, label }, i) => {
          const Icon = icons[kind];
          return (
            <div key={kind} className="dock-item" style={hue(kind)}>
              <Icon size={20} aria-hidden />
              <span>{label}</span>
              <kbd>{i + 1}</kbd>
            </div>
          );
        })}
      </div>
      <div className="panel problems">
        <TriangleAlert size={15} aria-hidden /> 2 problems
      </div>
    </>
  );
}
