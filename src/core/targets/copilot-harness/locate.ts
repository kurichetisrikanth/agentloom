import { paths } from './paths.ts';

/** What a file is, judged by where it is and what it is called. */
export type Place =
  | { type: 'agent' | 'skill' | 'prompt' | 'instruction'; slug: string; path: string }
  | { type: 'repository' | 'merge' | 'mcp' | 'project' | 'guide' | 'skill-file'; path: string };

export const PROJECT_FILE = 'agentloom.project.json';
/** The folders that are read, for a reader that can skip the rest. */
export const importFolders = ['agents', 'chatmodes', 'skills', 'prompts', 'instructions'].map(
  (name) => `.github/${name}`,
);
export const importFiles = [
  paths.repositoryInstructions,
  paths.merge,
  paths.mcp,
  paths.runGuide,
  PROJECT_FILE,
];

const single: Record<string, Exclude<Place, { slug: string }>['type']> = {
  [paths.repositoryInstructions]: 'repository',
  'copilot-instructions.md': 'repository',
  [paths.merge]: 'merge',
  [paths.mcp]: 'mcp',
  [paths.runGuide]: 'guide',
  [PROJECT_FILE]: 'project',
};

const patterns: [RegExp, Extract<Place, { slug: string }>['type']][] = [
  [/^\.github\/agents\/([^/]+?)(?:\.agent)?\.md$/i, 'agent'],
  [/^\.github\/skills\/([^/]+)\/SKILL\.md$/i, 'skill'],
  [/^(?:.*\/)?([^/]+)\.(?:agent|chatmode)\.md$/i, 'agent'],
  [/^(?:.*\/)?([^/]+)\.prompt\.md$/i, 'prompt'],
  [/^(?:.*\/)?([^/]+)\.instructions\.md$/i, 'instruction'],
  [/^(?:.*\/)?([^/]+)\/SKILL\.md$/i, 'skill'],
];

const isJunk = (path: string) => /(?:^|\/)(?:__MACOSX|node_modules|\.git)\//.test(path);

/** Where a file with this name belongs, when it was given without its folder. */
const home = { agent: paths.agent, skill: paths.skill, instruction: paths.instruction };

function placeOf(path: string): Place | null {
  if (Object.hasOwn(single, path)) {
    const type = single[path];
    if (type) return { type, path };
  }
  for (const [pattern, type] of patterns) {
    const slug = pattern.exec(path)?.[1];
    if (!slug) continue;
    const isLoose = !path.startsWith('.github/') && type !== 'prompt' && !/chatmode/i.test(path);
    return { type, slug, path: isLoose ? home[type](slug) : path };
  }
  return /^\.github\/skills\/[^/]+\/./.test(path) ? { type: 'skill-file', path } : null;
}

/**
 * Gives paths as seen from the project, for files that come with a folder around them. When
 * `.github` itself was chosen, its name is put back. Null for files outside the project.
 */
function insideProject(all: string[]): (path: string) => string | null {
  const roots = all.flatMap((path) => {
    const at = `/${path}`.indexOf('/.github/');
    return at < 0 ? [] : [path.slice(0, at)];
  });
  const [root] = roots.sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  if (root !== undefined) {
    return (path) => {
      const inside = path.startsWith(root) ? path.slice(root.length) : '';
      return inside.startsWith('.github/') || Object.hasOwn(single, inside) ? inside : null;
    };
  }
  const folder = /^(?:.*?\/)?((?:agents|chatmodes|skills|prompts|instructions)\/.*)$/;
  return (path) => {
    const found = folder.exec(path)?.[1];
    if (found) return `.github/${found}`;
    // A single file, or a folder with only the files around `.github`.
    const name = path.split('/').at(-1) ?? '';
    return Object.hasOwn(single, name) ? name : path;
  };
}

/** Finds the files that can be read. The keys are the paths as they were given. */
export function locate(all: string[]): Map<string, Place> {
  const wanted = all.filter((path) => !isJunk(path));
  const inside = insideProject(wanted);
  return new Map(
    wanted.flatMap((given): [string, Place][] => {
      const path = inside(given);
      const place = path && placeOf(path);
      return place ? [[given, place]] : [];
    }),
  );
}
