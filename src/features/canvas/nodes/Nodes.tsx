import { Group, Play, Square, TriangleAlert } from 'lucide-react';
import {
  type CSSProperties,
  createContext,
  type DragEvent,
  type ReactNode,
  useContext,
} from 'react';
import { cn } from '@/lib/utils';
import { hueOf, type ItemKind, items } from '../../items';
import './nodes.css';

export type NodeLook = 'normal' | 'hover' | 'selected' | 'drop' | 'over' | 'dimmed' | 'problem';
type Look = { look?: NodeLook };
export type Attached = { kind: ItemKind; label: string; id?: string };

/** What is wrong with a node, for its badge. */
export const NodeProblems = createContext<{
  summary: string;
  isError: boolean;
  title: string;
} | null>(null);

function Frame({
  form,
  kind,
  look = 'normal',
  children,
}: Look & { form: string; kind?: ItemKind; children: ReactNode }) {
  const found = useContext(NodeProblems);
  const badge =
    found ?? (look === 'problem' ? { summary: '1 problem', isError: true, title: '' } : null);
  return (
    <div
      className={cn('al-node', `al-${form}`)}
      data-look={look === 'normal' && found?.isError ? 'problem' : look}
      style={kind && ({ '--hue': hueOf(kind) } as CSSProperties)}
    >
      {children}
      {badge && (
        <span className="al-badge" data-error={badge.isError} title={badge.title}>
          <TriangleAlert size={12} aria-hidden /> {badge.summary}
        </span>
      )}
    </div>
  );
}

/** `full` is for a title that can be cut off. Pointing at it shows all of it. */
function Head({ kind, title, full }: { kind: ItemKind; title: string; full?: boolean }) {
  const Icon = items[kind].icon;
  return (
    <div className="al-head">
      <span className="al-mark">
        <Icon size={19} aria-hidden />
      </span>
      <span className="al-title" title={full ? title : undefined}>
        {title}
      </span>
    </div>
  );
}

export function AgentNode(
  p: Look & {
    name: string;
    description: string;
    attached: Attached[];
    /** Shown instead of the list when zoomed out. */
    count?: string;
    /** The item that was just attached, so it can settle into place. */
    landed?: string | null;
    onDragItem?: (event: DragEvent, item: Attached) => void;
    children?: ReactNode;
  },
) {
  return (
    <Frame form="agent" kind="agent" look={p.look}>
      <Head kind="agent" title={p.name} />
      <p>{p.description}</p>
      {p.count && <span className="al-count">{p.count}</span>}
      <ul>
        {p.attached.map((item) => {
          const Icon = items[item.kind].icon;
          return (
            <li
              key={`${item.kind}-${item.id ?? item.label}`}
              className={cn(p.onDragItem && 'nodrag nopan', item.id === p.landed && 'al-landed')}
              style={{ '--hue': hueOf(item.kind) } as CSSProperties}
              data-item={item.id}
              data-kind={item.kind}
              draggable={!!p.onDragItem}
              onDragStart={(event) => p.onDragItem?.(event, item)}
            >
              <Icon size={14} aria-label={items[item.kind].label} />
              <span>{item.label}</span>
            </li>
          );
        })}
        {p.children}
      </ul>
    </Frame>
  );
}

/** Prompt, skill, MCP tool and instruction share a compact card. Each has its own outline. */
export function CompactNode(
  p: Look & { kind: 'instruction' | 'prompt' | 'skill' | 'mcp'; title: string; preview: string },
) {
  return (
    <Frame form={p.kind} kind={p.kind} look={p.look}>
      <Head kind={p.kind} title={p.title} />
      <p className={p.kind === 'prompt' ? 'font-mono' : undefined}>{p.preview}</p>
    </Frame>
  );
}

/** A way out of a step. `open` means that it does not lead anywhere yet. */
export type ExitRow = { id: string; name: string; open?: boolean };

/** One row for each way out. `handle` draws the point where its line starts. */
function Exits({ exits, handle }: { exits: ExitRow[]; handle?: (id: string) => ReactNode }) {
  return (
    <ul>
      {exits.map(({ id, name, open }) => (
        <li
          key={id}
          data-open={open}
          title={open ? `${name || 'No name'}: not connected yet` : name}
        >
          <span>{name || 'No name'}</span>
          {handle ? handle(id) : <i />}
        </li>
      ))}
    </ul>
  );
}
type WithExits = Look & {
  question: string;
  exits: ExitRow[];
  handle?: (id: string) => ReactNode;
};

export function DecisionNode(p: WithExits) {
  return (
    <Frame form="decision" kind="decision" look={p.look}>
      <Head kind="decision" title={p.question} full />
      <Exits exits={p.exits} handle={p.handle} />
    </Frame>
  );
}

export function AskNode(p: WithExits) {
  return (
    <Frame form="ask" kind="ask" look={p.look}>
      <Head kind="ask" title={p.question} full />
      <Exits exits={p.exits} handle={p.handle} />
    </Frame>
  );
}

export function GateNode(
  p: Look & { title: string; strength: 'ask' | 'strict'; children?: ReactNode },
) {
  const Icon = items.gate.icon;
  return (
    <Frame form="gate" kind="gate" look={p.look}>
      <span className={cn('al-beam', p.strength)} />
      <Icon size={22} aria-hidden />
      <span className="al-title" title={p.title}>
        {p.title}
      </span>
      <span className="al-strength">{p.strength === 'strict' ? 'Strict' : 'Ask'}</span>
      {p.children}
    </Frame>
  );
}

export function SubflowNode(p: Look & { name: string; steps: string }) {
  return (
    <Frame form="subflow" kind="subflow" look={p.look}>
      <Head kind="subflow" title={p.name} />
      <p>{p.steps}</p>
    </Frame>
  );
}

export function GroupNode(p: Look & { title: string }) {
  return (
    <Frame form="group" look={p.look}>
      <span className="al-tab">{p.title}</span>
    </Frame>
  );
}

/** A collapsed group. */
export function FoldedGroupNode(p: Look & { title: string; steps: string }) {
  return (
    <Frame form="folded" look={p.look}>
      <div className="al-head">
        <span className="al-mark">
          <Group size={19} aria-hidden />
        </span>
        <span className="al-title">{p.title}</span>
      </div>
      <p>{p.steps}</p>
    </Frame>
  );
}

export function EndpointNode(p: Look & { type: 'start' | 'end' }) {
  const Icon = p.type === 'start' ? Play : Square;
  return (
    <Frame form={p.type} look={p.look}>
      <Icon size={12} fill="currentColor" aria-hidden />
      {p.type === 'start' ? 'Start' : 'End'}
    </Frame>
  );
}
