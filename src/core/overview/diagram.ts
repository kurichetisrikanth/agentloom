import { titleOf } from '../compile/plan.ts';
import { flowFirst, positionsOf, retryLines, widthOf } from '../edit/flow.ts';
import { membersOf } from '../edit/groups.ts';
import { exitName, exitsOf } from '../model/graph.ts';
import type { Flow, FlowNode, Project } from '../model/project.ts';
import { html, type Markup } from './markup.ts';

/** Around the steps in between, so a line that leads back is never hidden behind them. */
export function wayBack(x1: number, y1: number, x2: number, y2: number, below: boolean) {
  const top = below ? Math.max(y1, y2) + 170 : Math.min(y1, y2) - 170;
  const r = 60;
  const path = [
    `M${x1} ${y1}`,
    `C${x1 + r} ${y1} ${x1 + r} ${top} ${x1 - 20} ${top}`,
    `L${x2 + 20} ${top}`,
    `C${x2 - r} ${top} ${x2 - r} ${y2} ${x2} ${y2}`,
  ].join('');
  return [path, (x1 + x2) / 2, top] as const;
}

/** A careful guess, because nothing can be measured here. In parts of the text size. */
function widthOfSign(sign: string) {
  if (
    /[\u1100-\u11ff\u2e80-\ud7ff\uf900-\ufaff\uff00-\uff60]|\p{Extended_Pictographic}/u.test(sign)
  )
    return 1.05;
  if (/[iljtfrI.,:;'|!() ]/.test(sign)) return 0.36;
  if (/[mwMW@%]/.test(sign)) return 0.92;
  return /[A-Z]/.test(sign) ? 0.7 : 0.58;
}
const widthOfText = (text: string, size: number) =>
  [...text].reduce((sum, sign) => sum + widthOfSign(sign), 0) * size;

/** Breaks a text into lines that fit. What is left over becomes three dots. */
export function wrap(text: string, width: number, size: number, most: number): string[] {
  const fits = (line: string) => widthOfText(line, size) <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    if (fits(line ? `${line} ${word}` : word)) {
      line = line ? `${line} ${word}` : word;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    // A word that is wider than the card is broken.
    for (const sign of word) {
      if (line && !fits(line + sign)) {
        lines.push(line);
        line = '';
      }
      line += sign;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= most) return lines;
  const signs = [...(lines[most - 1] ?? '')];
  while (signs.length > 0 && !fits(`${signs.join('')}…`)) signs.pop();
  return [...lines.slice(0, most - 1), `${signs.join('').trimEnd()}…`];
}

const kindLabels: Record<FlowNode['type'], string> = {
  start: 'Start',
  end: 'End',
  agent: 'Agent',
  prompt: 'Prompt',
  skill: 'Skill',
  mcp: 'MCP tool',
  decision: 'Decision',
  ask: 'Question',
  gate: 'Approval',
  subflow: 'Sub-flow',
};
const hue = (type: FlowNode['type']) =>
  type === 'start' || type === 'end'
    ? 'var(--wire)'
    : type === 'gate'
      ? 'var(--gate-ink)'
      : `var(--${type})`;

type Box = {
  node: FlowNode;
  x: number;
  /** The top. */
  y: number;
  width: number;
  height: number;
  title: string[];
  about: string[];
  /** Where each line starts, measured from the top. */
  exits: Map<string, number>;
  rows: { name: string; y: number }[];
};

const PAD = 14;
const TITLE = 19;
const ROW = 30;

function boxOf(project: Project, flow: Flow, node: FlowNode, at: { x: number; y: number }): Box {
  const width = widthOf(node.type);
  const edges = exitsOf(flow, node.id);
  const box = { node, x: at.x, width, about: [] as string[], rows: [] as Box['rows'] };
  const placed = (height: number, title: string[], exits: Map<string, number>) => ({
    ...box,
    y: at.y - height / 2,
    height,
    title,
    exits,
  });
  if (node.type === 'start' || node.type === 'end') {
    return placed(36, [kindLabels[node.type]], new Map(edges.map(({ id }) => [id, 18])));
  }
  if (node.type === 'gate') {
    const exits = edges.map(({ id }, i): [string, number] => [id, i === 0 ? 70 : 120]);
    return placed(140, wrap(titleOf(project, node), width - 16, 15, 4), new Map(exits));
  }
  const inner = width - 2 * PAD;
  const isChoice = node.type === 'decision' || node.type === 'ask';
  const title = wrap(titleOf(project, node), inner, 15, isChoice ? 4 : 3);
  if (node.type === 'agent') {
    const agent = project.agents.find(({ id }) => id === node.agentId);
    box.about = agent?.description.trim() ? wrap(agent.description, inner, 12.5, 2) : [];
  }
  let height = PAD + 18 + title.length * TITLE + PAD;
  if (box.about.length > 0) height += 4 + box.about.length * 17;
  if (!isChoice) return placed(height, title, new Map(edges.map(({ id }) => [id, height / 2])));
  box.rows = edges.map((edge, i) => ({ name: exitName(edge), y: height - 4 + i * ROW }));
  const exits = new Map(edges.map(({ id }, i) => [id, height - 4 + i * ROW + ROW / 2 - 2]));
  return placed(height + edges.length * ROW + 4, title, exits);
}

function drawBox({ node, x, y, width, height, title, about, rows }: Box): Markup {
  const middle = x + width / 2;
  const lines = (texts: string[], from: number, step: number, look: string, centred = false) =>
    texts.map(
      (text, i) =>
        html`<text class="${look}" x="${centred ? middle : x + PAD}" y="${from + i * step}"${centred ? html` text-anchor="middle"` : ''}>${text}</text>`,
    );
  if (node.type === 'start' || node.type === 'end') {
    return html`<rect class="card" x="${x}" y="${y}" width="${width}" height="${height}" rx="18"/>${lines(title, y + 23, 0, 'title', true)}`;
  }
  if (node.type === 'gate') {
    const strict = node.strength === 'strict';
    const beam = (from: number, to: number) =>
      html`<line class="beam" x1="${middle}" x2="${middle}" y1="${from}" y2="${to}"${strict ? '' : html` stroke-dasharray="9 7"`}/>`;
    const top = y + height / 2 - (title.length * 18) / 2 - 2;
    return html`${beam(y - 52, y)}${beam(y + height, y + height + 52)}<rect class="card gate" x="${x}" y="${y}" width="${width}" height="${height}" rx="18"/>${lines(['Approval'], y + 22, 0, 'kind gate-ink', true)}${lines(title, top + 14, 18, 'title gate-ink', true)}<rect class="strength" x="${middle - 28}" y="${y + height - 30}" width="56" height="20" rx="10"/><text class="on-gate" x="${middle}" y="${y + height - 16}" text-anchor="middle">${strict ? 'Strict' : 'Ask'}</text>`;
  }
  const colour = hue(node.type);
  const stack =
    node.type === 'subflow' &&
    html`<rect class="card" x="${x + 10}" y="${y + height - 24}" width="${width - 20}" height="30" rx="16"/>`;
  const from = y + PAD + 30;
  return html`${stack}<rect class="card" x="${x}" y="${y}" width="${width}" height="${height}" rx="18"/><rect x="${x + PAD}" y="${y + PAD}" width="9" height="9" rx="${node.type === 'decision' ? 1 : 4.5}" fill="${colour}"/><text class="kind" x="${x + PAD + 15}" y="${y + PAD + 9}" fill="${colour}">${kindLabels[node.type]}</text>${lines(title, from, TITLE, 'title')}${lines(about, from + title.length * TITLE + 2, 17, 'about')}${rows.map(
    (row) =>
      html`<rect class="row" x="${x + 8}" y="${y + row.y}" width="${width - 16}" height="${ROW - 4}" rx="11"/><text class="exit" x="${x + width - 20}" y="${y + row.y + 17}" text-anchor="end">${wrap(row.name || 'No name', width - 40, 13, 1)}</text>`,
  )}`;
}

export type Diagram = { svg: Markup; width: number };

/** One workflow as it is on the canvas, drawn without a browser. `key` keeps IDs in a page apart. */
export function drawFlow(project: Project, flow: Flow, key: string): Diagram {
  const places = positionsOf(flowFirst(project, flow.id));
  const boxes = new Map(
    flow.nodes.map((node) => [
      node.id,
      boxOf(project, flow, node, places[node.id] ?? { x: 0, y: 0 }),
    ]),
  );
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const cover = (x1: number, y1: number, x2: number, y2: number) => {
    left = Math.min(left, x1);
    top = Math.min(top, y1);
    right = Math.max(right, x2);
    bottom = Math.max(bottom, y2);
  };
  for (const { node, x, y, width, height } of boxes.values()) {
    const beam = node.type === 'gate' ? 52 : 6;
    cover(x, y - beam, x + width, y + height + beam);
  }

  const retries = retryLines(flow);
  const kinds = new Set<FlowNode['type']>();
  const labels: Markup[] = [];
  const lines = flow.edges.flatMap((edge, i) => {
    const from = boxes.get(edge.from);
    const to = boxes.get(edge.to ?? '');
    if (!from || !to) return [];
    const exits = exitsOf(flow, edge.from);
    const x1 = from.x + from.width;
    const y1 = from.y + (from.exits.get(edge.id) ?? from.height / 2);
    const x2 = to.x;
    const y2 = to.y + to.height / 2;
    const below = exits.indexOf(edge) >= exits.length / 2 && exits.length > 1;
    const half = Math.max(30, (x2 - x1) / 2);
    const [path, x, y] =
      x2 < x1
        ? wayBack(x1, y1, x2, y2, below || y1 > y2 + 60)
        : [
            `M${x1} ${y1}C${x1 + half} ${y1} ${x2 - half} ${y2} ${x2} ${y2}`,
            (x1 + x2) / 2,
            (y1 + y2) / 2,
          ];
    const retry = retries.has(edge.id);
    const text = [
      from.rows.length > 0 ? '' : exitName(edge),
      retry ? `up to ${edge.maxAttempts}×` : '',
    ]
      .filter(Boolean)
      .join(', ');
    if (x2 < x1) cover(x2 - 46, y - 14, x1 + 46, y + 14);
    if (text) {
      const width = widthOfText(text, 12) + 18;
      cover(x - width / 2, y - 12, x + width / 2, y + 12);
      labels.push(
        html`<rect class="label" x="${x - width / 2}" y="${y - 11}" width="${width}" height="22" rx="11"/><text class="line-text" x="${x}" y="${y + 4}" text-anchor="middle">${text}</text>`,
      );
    }
    kinds.add(to.node.type);
    return [
      html`<linearGradient id="${key}-line${i}" gradientUnits="userSpaceOnUse" x1="${x1}" x2="${x2}" y1="0" y2="0"><stop stop-color="${hue(from.node.type)}"/><stop offset="1" stop-color="${hue(to.node.type)}"/></linearGradient><path class="line" d="${path}" stroke="url(#${key}-line${i})" marker-end="url(#${key}-${to.node.type})"${retry && html` stroke-dasharray="7 6"`}/>`,
    ];
  });

  const frames = flow.groups.flatMap((group) => {
    const inside = membersOf(flow, group.id).flatMap(({ id }) => boxes.get(id) ?? []);
    if (inside.length === 0) return [];
    const x = Math.min(...inside.map((box) => box.x)) - 24;
    const y = Math.min(...inside.map((box) => box.y)) - 24;
    const width = Math.max(...inside.map((box) => box.x + box.width)) + 24 - x;
    const height = Math.max(...inside.map((box) => box.y + box.height)) + 24 - y;
    cover(x, y - 24, x + width, y + height);
    return [
      html`<rect class="group" x="${x}" y="${y}" width="${width}" height="${height}" rx="18"/><text class="title" x="${x + 4}" y="${y - 8}">${wrap(group.title, width, 15, 1)}</text>`,
    ];
  });

  const [x, y] = [Math.floor(left) - 20, Math.floor(top) - 20];
  const width = Math.ceil(right) + 20 - x;
  const height = Math.ceil(bottom) + 20 - y;
  const markers = [...kinds].map(
    (type) =>
      html`<marker id="${key}-${type}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z" fill="${hue(type)}"/></marker>`,
  );
  const svg = html`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram of ${flow.name}. The steps are listed below." viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}"><defs>${markers}</defs>${frames}${lines}${[...boxes.values()].map(drawBox)}${labels}</svg>`;
  return { svg, width };
}
