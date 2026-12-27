/** Unix line endings, and no blank lines at either end. */
export const clean = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd();

export const oneLine = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Joins blocks with one blank line between them, and skips empty ones. */
export const blocks = (...parts: (string | false | null | undefined)[]) =>
  parts
    .map((part) => (part ? clean(part) : ''))
    .filter(Boolean)
    .join('\n\n');

export const section = (heading: string, body: string | undefined) =>
  body && clean(body) ? `${heading}\n\n${clean(body)}` : '';

/** Inline code that stays intact even if the text contains backticks. */
export function code(text: string) {
  const value = oneLine(text);
  const longest = Math.max(0, ...(value.match(/`+/g) ?? []).map((run) => run.length));
  if (longest === 0) return `\`${value}\``;
  const fence = '`'.repeat(longest + 1);
  return `${fence} ${value} ${fence}`;
}

export const numbered = (items: string[]) => items.map((item, i) => `${i + 1}. ${item}`).join('\n');

export const bullets = (items: string[]) => items.map((item) => `- ${item}`).join('\n');

export const quote = (text: string) =>
  clean(text)
    .split('\n')
    .map((row) => (row ? `> ${row}` : '>'))
    .join('\n');

const cell = (text: string) => oneLine(text).replace(/\|/g, '\\|');

export const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => '---'), ...rows]
    .map((row, i) =>
      i === 1 ? `|${row.join('|')}|` : `| ${row.map((text) => cell(text)).join(' | ')} |`,
    )
    .join('\n');

/** "a", "a and b", "a, b and c" */
export const list = (items: string[], word = 'and') =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1)}`;

const names = (text: string, pattern: RegExp) => [
  ...new Set([...text.matchAll(pattern)].map((match) => match[1] ?? '')),
];

/** `{{UPPER_CASE}}`: something the user fills in at work before using the files. */
export const placeholders = (text: string) => names(text, /\{\{\s*([A-Z][A-Z0-9_]*)\s*\}\}/g);

/** Any other `{{name}}`: something the agent fills from the conversation. */
export const variables = (text: string) =>
  names(text, /\{\{\s*([^{}\s][^{}]*?)\s*\}\}/g).filter((name) => !/^[A-Z][A-Z0-9_]*$/.test(name));
