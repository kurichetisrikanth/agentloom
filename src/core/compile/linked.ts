import type { At } from '../edit/fields.ts';
import type { OutputFile } from '../problems.ts';
import { clean } from './markdown.ts';

/** Lines of a text that come from one item or step. Lines count from 0, and `to` is not included. */
export type Link = { from: number; to: number; at: At };
/** Text that knows where it comes from. The text is already clean. */
export type Linked = { text: string; links: Link[] };
/** A file with its links. `owner` is the item that the whole file is for. */
export type LinkedFile = OutputFile & { owner?: At; links: Link[] };

const linesIn = (text: string) => text.split('\n').length;

/** Text that comes from one item. */
export function linked(input: string, at?: At): Linked {
  const text = clean(input);
  return { text, links: text && at ? [{ from: 0, to: linesIn(text), at }] : [] };
}

/** Text in which each line can come from another item, such as a table or a list. */
export function linkedLines(text: string, places: (At | undefined)[]): Linked {
  return { text, links: places.flatMap((at, i) => (at ? [{ from: i, to: i + 1, at }] : [])) };
}

const moved = (links: Link[], by: number) =>
  links.map(({ from, to, at }) => ({ from: from + by, to: to + by, at }));

/** The same as `blocks`: one blank line between the parts, and empty ones are skipped. */
export function join(...parts: (Linked | string | false | null | undefined)[]): Linked {
  const texts: string[] = [];
  const links: Link[] = [];
  let line = 0;
  for (const part of parts) {
    if (!part) continue;
    const { text, links: own } = typeof part === 'string' ? linked(part) : part;
    if (!text) continue;
    links.push(...moved(own, line));
    texts.push(text);
    line += linesIn(text) + 1;
  }
  return { text: texts.join('\n\n'), links };
}

/** The same as `section`: nothing at all when there is no text below the heading. */
export function under(heading: string, ...parts: Linked[]): Linked {
  const body = join(...parts);
  return body.text ? join(heading, body) : body;
}

/** A file with text around the linked part. `before` ends with a line break. */
export function fileOf(
  path: string,
  before: string,
  body: Linked,
  after: string,
  owner?: At,
): LinkedFile {
  return {
    path,
    content: `${before}${body.text}${after}`,
    links: moved(body.links, linesIn(before) - 1),
    ...(owner && { owner }),
  };
}

/** The item that a line comes from: the closest link, or else the item the file is for. */
export function sourceOf({ links, owner }: LinkedFile, line: number): At | undefined {
  const around = links.filter(({ from, to }) => from <= line && line < to);
  return around.sort((a, b) => a.to - a.from - (b.to - b.from))[0]?.at ?? owner;
}

export const sameItem = (a: At | undefined, b: At | undefined) =>
  a?.list === b?.list && a?.id === b?.id;

export type PartSize = { at: At | undefined; size: number };

/** How many characters of a file come from each item, largest first. Adds up to the whole file. */
export function partSizes(file: LinkedFile): PartSize[] {
  const parts: PartSize[] = [];
  const lines = file.content.split('\n');
  lines.forEach((line, i) => {
    const at = sourceOf(file, i);
    const size = line.length + (i < lines.length - 1 ? 1 : 0);
    const part = parts.find((entry) => sameItem(entry.at, at));
    if (part) part.size += size;
    else parts.push({ at, size });
  });
  return parts.filter(({ size }) => size > 0).sort((a, b) => b.size - a.size);
}
