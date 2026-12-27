/** "Coding style!" becomes "coding-style". Empty when nothing usable is left. */
export const slugify = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');

/** The first of "Agent", "Agent 2", "Agent 3" that is free. Compares ignoring case. */
export function unique(base: string, taken: string[], separator: ' ' | '-') {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  const stem = base.replace(/[ -]\d+$/, '') || base;
  let n = 2;
  while (used.has(`${stem}${separator}${n}`.toLowerCase())) n++;
  return `${stem}${separator}${n}`;
}
