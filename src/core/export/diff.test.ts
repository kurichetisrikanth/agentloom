// @vitest-environment node
import { expect, it } from 'vitest';
import { diffLines, shortDiff } from './diff.ts';

const marks = { same: ' ', old: '-', new: '+' };
const show = (a: string, b: string) =>
  diffLines(a, b).map(({ kind, text }) => `${marks[kind]}${text}`);

it('shows added, removed and kept lines', () => {
  expect(show('a\nb\nc', 'a\nx\nc\nd')).toEqual([' a', '-b', '+x', ' c', '+d']);
  expect(show('a', 'a')).toEqual([' a']);
  expect(show('a\r\nb', 'a\nb')).toEqual([' a', ' b']);
});

it('can always rebuild both texts', () => {
  const [a, b] = ['1\n2\n3\n2\n5\n6', '2\n3\n1\n2\n6\n6\n7'];
  const lines = diffLines(a, b);
  const without = (kind: string) =>
    lines
      .filter((line) => line.kind !== kind)
      .map((line) => line.text)
      .join('\n');
  expect(without('new')).toBe(a);
  expect(without('old')).toBe(b);
});

it('leaves out lines far from a change', () => {
  const rows = Array.from({ length: 20 }, (_, i) => String(i));
  const short = shortDiff(diffLines(rows.join('\n'), rows.with(10, 'x').join('\n')));
  expect(short[0]).toEqual({ kind: 'gap', count: 8 });
  expect(short.at(-1)).toEqual({ kind: 'gap', count: 7 });
  expect(short).toHaveLength(8);
});
