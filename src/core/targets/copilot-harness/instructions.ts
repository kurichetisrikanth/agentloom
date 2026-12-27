import { fileOf, join, type LinkedFile, linked } from '../../compile/linked.ts';
import { section } from '../../compile/markdown.ts';
import type { Project } from '../../model/project.ts';
import { frontmatter } from './frontmatter.ts';
import { paths } from './paths.ts';

export const markerName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'project';

export const startMarker = (name: string) => `<!-- agentloom:start ${name} -->`;
export const endMarker = (name: string) => `<!-- agentloom:end ${name} -->`;

export function renderInstructions(project: Project): LinkedFile[] {
  const files: LinkedFile[] = [];
  for (const { id, slug, body, scope, extra } of project.instructions) {
    if (scope.type !== 'files') continue;
    const before = frontmatter({ applyTo: scope.applyTo }, extra);
    files.push(
      fileOf(paths.instruction(slug), before, linked(body), '\n', { list: 'instructions', id }),
    );
  }
  const shared = join(
    ...project.instructions
      .filter(({ scope }) => scope.type === 'repository')
      .map(({ id, title, body }) =>
        linked(section(`## ${title}`, body), { list: 'instructions', id }),
      ),
  );
  if (shared.text) {
    const name = markerName(project.name);
    files.push(fileOf(paths.merge, `${startMarker(name)}\n`, shared, `\n${endMarker(name)}\n`));
  }
  return files;
}

export type Merged =
  | { ok: true; text: string; change: 'added' | 'replaced' | 'none' }
  | { ok: false; problem: string };

/**
 * Puts the exported block into the user's own copilot-instructions.md. A block between the same two
 * markers is replaced, and everything else stays exactly as it is.
 */
export function mergeInstructions(existing: string, exported: string): Merged {
  const rows = exported.trimEnd().split('\n');
  const [start = '', end = ''] = [rows[0], rows.at(-1)];
  const count = (marker: string) => existing.split(marker).length - 1;
  const from = existing.indexOf(start);
  const to = existing.indexOf(end);
  if (count(start) !== count(end) || count(start) > 1 || (from >= 0 && to < from)) {
    return {
      ok: false,
      problem: `The markers do not match. Your file needs ${start} once, followed by ${end} once, or neither of them.`,
    };
  }
  const newline = existing.includes('\r\n') ? '\r\n' : '\n';
  const block = rows.join(newline);
  if (from >= 0) {
    const text = existing.slice(0, from) + block + existing.slice(to + end.length);
    return { ok: true, text, change: text === existing ? 'none' : 'replaced' };
  }
  const gap = !existing.trim() ? '' : existing.endsWith('\n') ? newline : newline + newline;
  const kept = existing.trim() ? existing : '';
  return { ok: true, text: `${kept}${gap}${block}${newline}`, change: 'added' };
}
