import { parse, stringify } from 'yaml';
import { clean } from '../../compile/markdown.ts';

export type Fields = Record<string, string | boolean | string[] | undefined>;

export function withFrontmatter(fields: Fields, body: string) {
  const present = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  );
  // Long and multi-line values stay on one quoted line, so no line can look like a closing `---`.
  const yaml = stringify(present, { lineWidth: 0, blockQuote: false });
  return `---\n${yaml}---\n${clean(body)}\n`;
}

export function parseFrontmatter(text: string): { fields: Record<string, unknown>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return { fields: {}, body: text };
  const fields: unknown = parse(match[1] ?? '');
  return {
    fields: fields && typeof fields === 'object' ? (fields as Record<string, unknown>) : {},
    body: text.slice(match[0].length),
  };
}
