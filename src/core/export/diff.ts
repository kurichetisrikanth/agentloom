export type DiffLine = { kind: 'same' | 'old' | 'new'; text: string };

/** Above this many comparisons, the changed part is shown as fully replaced. */
const MOST = 4_000_000;

/** The lines that differ between two texts. Line endings are not compared. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.replace(/\r\n/g, '\n').split('\n');
  const b = after.replace(/\r\n/g, '\n').split('\n');
  const as = (kind: DiffLine['kind'], lines: string[]) => lines.map((text) => ({ kind, text }));
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  ) {
    end++;
  }
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  const middle = x.length * y.length > MOST ? [...as('old', x), ...as('new', y)] : compare(x, y);
  return [...as('same', a.slice(0, start)), ...middle, ...as('same', a.slice(a.length - end))];
}

/** The longest common part of two lists of lines, and what is only in one of them. */
function compare(x: string[], y: string[]): DiffLine[] {
  const width = y.length + 1;
  const best = new Uint32Array((x.length + 1) * width);
  const at = (i: number, j: number) => best[i * width + j] ?? 0;
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      best[i * width + j] =
        x[i] === y[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const lines: DiffLine[] = [];
  let [i, j] = [0, 0];
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      lines.push({ kind: 'same', text: x[i++] ?? '' });
      j++;
    } else if (i < x.length && (j >= y.length || at(i + 1, j) >= at(i, j + 1))) {
      lines.push({ kind: 'old', text: x[i++] ?? '' });
    } else lines.push({ kind: 'new', text: y[j++] ?? '' });
  }
  return lines;
}

export type DiffRow = DiffLine | { kind: 'gap'; count: number };

/** Only the changes, with a few lines around each. */
export function shortDiff(lines: DiffLine[], around = 2): DiffRow[] {
  const isNear = (i: number) =>
    lines.slice(Math.max(0, i - around), i + around + 1).some(({ kind }) => kind !== 'same');
  const rows: DiffRow[] = [];
  lines.forEach((line, i) => {
    const last = rows.at(-1);
    if (isNear(i)) rows.push(line);
    else if (last?.kind === 'gap') last.count++;
    else rows.push({ kind: 'gap', count: 1 });
  });
  return rows;
}
