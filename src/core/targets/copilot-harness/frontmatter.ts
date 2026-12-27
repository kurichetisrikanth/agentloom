import { stringify } from 'yaml';
import type { Extra } from '../../model/project.ts';

export type Fields = Record<string, string | boolean | string[] | undefined>;

/** The part of a file above its text. Fields of ours win over `extra` ones with the same name. */
export function frontmatter(fields: Fields, extra: Extra = {}) {
  const own = Object.entries(fields).filter(([, value]) => value !== undefined);
  const names = new Set(own.map(([name]) => name));
  const present = Object.fromEntries([
    ...own,
    ...Object.entries(extra).filter(([name]) => !names.has(name)),
  ]);
  // Long and multi-line values stay on one quoted line, so no line can look like a closing `---`.
  const yaml = stringify(present, { lineWidth: 0, blockQuote: false });
  return `---\n${yaml}---\n`;
}
