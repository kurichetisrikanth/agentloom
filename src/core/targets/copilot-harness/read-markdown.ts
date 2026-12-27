import { parse, YAMLParseError } from 'yaml';
import { clean } from '../../compile/markdown.ts';
import type { Extra } from '../../model/project.ts';

/** Something the user has to correct in a file. The message is shown as it is. */
export class FileProblem extends Error {}

export type MarkdownFile = { fields: Extra; body: string };

function readFields(yaml: string): Extra {
  let value: unknown;
  try {
    // Written out and read again, so only plain data is left: no dates, loops or special numbers.
    value = JSON.parse(JSON.stringify(parse(yaml, { logLevel: 'error' }) ?? {}));
  } catch (error) {
    if (!(error instanceof YAMLParseError)) {
      throw new FileProblem('The settings between the --- lines cannot be read.');
    }
    // Lines count from the first `---`.
    const line = (error.linePos?.[0].line ?? 0) + 1;
    const reason = error.message.split('\n')[0]?.replace(/ at line \d+, column \d+:?$/, '');
    throw new FileProblem(
      `Line ${line} of the settings cannot be read: ${reason}. Text with a colon or a # needs quotes around it.`,
    );
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new FileProblem(
      'The part between the --- lines must have settings such as "name: Planner".',
    );
  }
  return Object.fromEntries(Object.entries(value).filter(([name]) => name !== '__proto__'));
}

/** Splits a file into its settings and its text. Throws a `FileProblem` when it is broken. */
export function parseFrontmatter(input: string): MarkdownFile {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!/^---[ \t]*\n/.test(text)) return { fields: {}, body: text };
  const rows = text.split('\n');
  const end = rows.findIndex((row, i) => i > 0 && /^---[ \t]*$/.test(row));
  if (end < 0) throw new FileProblem('The settings at the top have no closing --- line.');
  return {
    fields: readFields(rows.slice(1, end).join('\n')),
    body: rows.slice(end + 1).join('\n'),
  };
}

/** The lines of a text that are headings, leaving out code blocks. */
function headingRows(rows: string[], isHeading: (row: string) => boolean) {
  const found: number[] = [];
  let fence: string | null = null;
  rows.forEach((row, i) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(row)?.[1];
    if (fence) {
      if (mark?.startsWith(fence) && row.trim() === mark) fence = null;
    } else if (mark) fence = mark;
    else if (isHeading(row)) found.push(i);
  });
  return found;
}

export type Titled = { title: string; body: string };

/** The `## Title` parts of a text, or null if there is anything else before the first one. */
export function titledParts(text: string): Titled[] | null {
  const rows = clean(text).split('\n');
  const starts = headingRows(rows, (row) => /^## \S/.test(row));
  if (starts[0] !== 0) return null;
  const parts = starts.map((from, i) => ({
    title: (rows[from] ?? '').slice(3).trim(),
    body: clean(rows.slice(from + 1, starts[i + 1]).join('\n')),
  }));
  return parts.every(({ body }) => body) ? parts : null;
}

const headings = [
  'Role',
  'Boundaries',
  'Instructions',
  'Prompts',
  'Skills',
  'Task',
  'Output format',
  'When you finish',
] as const;
export type Heading = (typeof headings)[number];
/** The parts of an agent's text, in the order that the export writes them. */
export type Parts = { lead: string } & Partial<Record<Heading, string>>;

/** Splits the text of an agent at the headings of our own export. Any other heading stays text. */
export function agentParts(text: string): Parts {
  const rows = clean(text).split('\n');
  const parts: Parts = { lead: '' };
  let name: Heading | 'lead' = 'lead';
  let last = -1;
  let from = 0;
  const close = (to: number) => {
    parts[name] = clean(rows.slice(from, to).join('\n'));
  };
  for (const i of headingRows(rows, (row) => row.startsWith('# '))) {
    const place = headings.findIndex((heading) => rows[i] === `# ${heading}`);
    // Our headings come in a fixed order, so one out of order is part of the text.
    if (place <= last) continue;
    close(i);
    [name, last, from] = [headings[place] ?? 'lead', place, i + 1];
  }
  close(rows.length);
  return parts;
}

/** Some parts as one text again, each with its heading. */
export const joinParts = (parts: Parts, names: Heading[]) =>
  names.flatMap((name) => (parts[name] ? [`# ${name}\n\n${parts[name]}`] : [])).join('\n\n');
