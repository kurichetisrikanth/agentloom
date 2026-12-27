import { slugify } from '../../edit/names.ts';
import { type Place, PROJECT_FILE } from './locate.ts';
import { paths } from './paths.ts';
import { parseFrontmatter } from './read-markdown.ts';

export type PasteKind = Exclude<Place['type'], 'merge' | 'guide' | 'skill-file'>;

/** Where a pasted text would be if it were a file. */
export function pastePath(kind: PasteKind, name: string): string {
  const slug = name.trim() || 'pasted';
  switch (kind) {
    case 'agent':
      return paths.agent(slug);
    case 'skill':
      return paths.skill(slug);
    case 'prompt':
      return `.github/prompts/${slug}.prompt.md`;
    case 'instruction':
      return paths.instruction(slug);
    case 'repository':
      return paths.repositoryInstructions;
    case 'mcp':
      return paths.mcp;
    case 'project':
      return PROJECT_FILE;
  }
}

/** What a pasted text most likely is. The user can choose something else. */
export function guessPaste(text: string): { kind: PasteKind; name: string } {
  if (/^\s*\{/.test(text)) {
    return { kind: /"schemaVersion"/.test(text) ? 'project' : 'mcp', name: '' };
  }
  if (text.includes('<!-- agentloom:start ')) return { kind: 'repository', name: '' };
  try {
    const { fields } = parseFrontmatter(text.trimStart());
    const name = typeof fields.name === 'string' ? slugify(fields.name) : '';
    if ('applyTo' in fields) return { kind: 'instruction', name };
    if ('agent' in fields || 'mode' in fields) return { kind: 'prompt', name };
    const isCommand = 'disable-model-invocation' in fields || 'argument-hint' in fields;
    if (isCommand && !('tools' in fields)) return { kind: 'skill', name };
    return { kind: 'agent', name };
  } catch {
    return { kind: 'agent', name: '' };
  }
}
