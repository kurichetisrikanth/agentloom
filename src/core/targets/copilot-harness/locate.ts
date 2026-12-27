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

/**
 * The folder that holds `.github`, for files that come with a folder around them. When `.github`
 * itself was chosen, its name is put back.
 */
function rootOf(all: string[]): (path: string) => string | null {
  const roots = all.flatMap((path) => {
    const at = `/${path}`.indexOf('/.github/');
    return at < 0 ? [] : [path.slice(0, at)];
  });
  const [root] = roots.sort((a, b) => a.length - b.length);
  if (root !== undefined) {
    return (path) => (path.startsWith(root) ? path.slice(root.length) : null);
  }
  const inside = /^(?:.*?\/)?((?:agents|chatmodes|skills|prompts|instructions)\/.*)$/;
  return (path) => {
    const found = inside.exec(path)?.[1];
    if (found) return `.github/${found}`;
    // A single file, or a folder with only the files around `.github`.
    const name = path.split('/').at(-1) ?? '';
    return name in single ? name : path;
  };
}

/** Finds the files that can be read. The keys are the paths as they were given. */
export function locate(all: string[]): Map<string, Place> {
  const wanted = all.filter((path) => !isJunk(path));
  const inRoot = rootOf(wanted);
  const places = new Map<string, Place>();
  for (const given of wanted) {
    const path = inRoot(given);
    if (!path) continue;
    const type = Object.hasOwn(single, path) ? single[path] : undefined;
    const match = patterns
      .map(([pattern, kind]) => ({ kind, slug: pattern.exec(path)?.[1] }))
      .find(({ slug }) => slug);
    if (type) places.set(given, { type, path });
    else if (match?.slug) places.set(given, { type: match.kind, slug: match.slug, path });
    else if (/^\.github\/skills\/[^/]+\/./.test(path))
      places.set(given, { type: 'skill-file', path });
  }
  return places;
}
