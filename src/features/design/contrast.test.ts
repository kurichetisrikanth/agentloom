import { describe, expect, it } from 'vitest';
import { directions, type ItemKind, type Theme } from './directions';

const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Same maths as CSS color-mix(in srgb, a 16%, b). */
const tint = (a: string, b: string) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(
        Number.parseInt(a.slice(i, i + 2), 16) * 0.16 +
          Number.parseInt(b.slice(i, i + 2), 16) * 0.84,
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const kinds: ItemKind[] = [
  'agent',
  'instruction',
  'prompt',
  'skill',
  'tool',
  'decision',
  'ask',
  'subflow',
];

describe.each(directions)('$name contrast', ({ tokens }) => {
  it.each<Theme>(['light', 'dark'])('meets AA in the %s theme', (theme) => {
    const t = tokens[theme];
    const checks: [string, string, string, number][] = [
      ['accent on surface', t.accent, t.surface, 4.5],
      ['text on accent', t.onAccent, t.accent, 4.5],
      ['gate ink on surface', t.gateInk, t.surface, 4.5],
      ['text on gate', t.onGate, t.gate, 4.5],
      ['wire on canvas', t.wire, t.canvas, 3],
    ];
    for (const bg of ['canvas', 'surface', 'raised'] as const) {
      checks.push([`text on ${bg}`, t.text, t[bg], 4.5], [`muted on ${bg}`, t.muted, t[bg], 4.5]);
    }
    for (const kind of kinds) {
      checks.push([`${kind} on surface`, t[kind], t.surface, 4.5]);
      checks.push([`${kind} on raised`, t[kind], t.raised, 4.5]);
      checks.push([`text on ${kind} tint`, t.text, tint(t[kind], t.surface), 4.5]);
      checks.push([`${kind} icon on its tint`, t[kind], tint(t[kind], t.surface), 3]);
      checks.push([`surface on ${kind}`, t.surface, t[kind], 4.5]);
    }
    const failures = checks
      .filter(([, a, b, min]) => contrast(a, b) < min)
      .map(([name, a, b]) => `${name}: ${contrast(a, b).toFixed(2)}`);
    expect(failures).toEqual([]);
  });
});
