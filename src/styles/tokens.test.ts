import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { palettes } from '@/state/ui';

const css = ['tokens', 'themes']
  .map((name) => readFileSync(`src/styles/${name}.css`, 'utf8'))
  .join('');
const block = (selector: string) => {
  const body = css.split(`${selector} {`)[1]?.split('\n}')[0] ?? '';
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]),
  ) as Record<string, string>;
};
const root = ':is(:root, .swatch)';
const themes = Object.fromEntries(
  palettes.flatMap((name) => {
    const own = name === 'clear' ? root : `${root}[data-palette="${name}"]`;
    return [
      [`${name} light`, block(own)],
      [`${name} dark`, block(`${own}[data-theme="dark"]`)],
    ];
  }),
);

/** How solid the panels of Glass are, from design.css. */
const solid =
  Number(
    /--panel: color-mix\(in srgb, var\(--surface\) (\d+)%/.exec(
      readFileSync('src/styles/design.css', 'utf8'),
    )?.[1],
  ) / 100;

/** How strong the colour of a tile is in Bento, and the part of the lines in its page. */
const part = (rule: RegExp) =>
  Number(rule.exec(readFileSync('src/styles/design.css', 'utf8'))?.[1]) / 100;
const fill = part(/--card: color-mix\(in srgb, var\(--hue\) (\d+)%/);
const page = part(/--page: color-mix\(in srgb, var\(--wire\) (\d+)%/);

const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const luminance = (rgb: number[]) => {
  const [r = 0, g = 0, b = 0] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const kinds = ['agent', 'instruction', 'prompt', 'skill', 'mcp', 'decision', 'ask', 'subflow'];

it.each(Object.entries(themes))('%s sets every colour', (_, theme) => {
  expect(Object.keys(theme)).toEqual(Object.keys(themes['clear light'] ?? {}));
});

describe.each(Object.entries(themes))('%s theme', (title, theme) => {
  /** High contrast promises the stricter AAA level for text. */
  const forText = title.startsWith('contrast') ? 7 : 4.5;
  const get = (name: string) => {
    const hex = theme[name];
    if (!hex) throw new Error(`Missing token --${name}`);
    return channels(hex);
  };
  /** Same maths as `color-mix(in srgb, hue 16%, surface)`. */
  const tint = (name: string) =>
    get(name).map((v, i) => v * 0.16 + (get('surface')[i] ?? 0) * 0.84);

  /** A panel of Glass over a colour behind it. The blur leaves half of it, the rest is canvas. */
  const glass = (behind: string) =>
    get('surface').map((v, i) => {
      const blurred = ((get(behind)[i] ?? 0) + (get('canvas')[i] ?? 0)) / 2;
      return v * solid + blurred * (1 - solid);
    });
  // High contrast has solid panels.
  const behind = title.startsWith('contrast')
    ? []
    : ['surface', 'canvas', 'text', 'gate', 'problem', ...kinds];

  const mix = (a: string, share: number, b: string) =>
    get(a).map((v, i) => v * share + (get(b)[i] ?? 0) * (1 - share));
  // High contrast has plain cards.
  const filled = title.startsWith('contrast') ? [] : [...kinds, 'gate-ink'];

  const cases: [string, number[], number[], number][] = [
    ['text on accent', get('on-accent'), get('accent'), forText],
    ['text on gate', get('on-gate'), get('gate'), forText],
    ['gate ink on surface', get('gate-ink'), get('surface'), forText],
    ['text on problem', get('on-problem'), get('problem'), forText],
    ['problem on surface', get('problem'), get('surface'), forText],
    ['wire on canvas', get('wire'), get('canvas'), 3],
    ...['canvas', 'surface', 'raised'].flatMap((bg): [string, number[], number[], number][] => [
      [`text on ${bg}`, get('text'), get(bg), forText],
      [`muted on ${bg}`, get('muted'), get(bg), forText],
    ]),
    // In the dark the page is deeper than the canvas, so what is readable there is readable here.
    ...(title.endsWith('light')
      ? [
          ['muted on the page of Bento', get('muted'), mix('wire', page, 'canvas'), forText] as [
            string,
            number[],
            number[],
            number,
          ],
        ]
      : []),
    ...filled.flatMap((kind) =>
      ['text', 'muted', kind].map((ink): [string, number[], number[], number] => [
        `${ink} on a ${kind} tile`,
        get(ink),
        mix(kind, fill, 'surface'),
        forText,
      ]),
    ),
    ...behind.flatMap((back) =>
      ['text', 'muted', 'problem', ...kinds].map((ink): [string, number[], number[], number] => [
        `${ink} on glass over ${back}`,
        get(ink),
        glass(back),
        forText,
      ]),
    ),
    ...kinds.flatMap((kind): [string, number[], number[], number][] => [
      [`${kind} on surface`, get(kind), get('surface'), forText],
      [`${kind} on raised`, get(kind), get('raised'), forText],
      [`${kind} icon on its tint`, get(kind), tint(kind), 3],
      [`${kind} wire on canvas`, get(kind), get('canvas'), 3],
    ]),
  ];
  it.each(cases)('%s has enough contrast', (_name, a, b, min) => {
    expect(contrast(a, b)).toBeGreaterThanOrEqual(min);
  });
});
