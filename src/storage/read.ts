import { type Unzipped, unzipSync } from 'fflate';
import type { OutputFile } from '@/core/problems';
import { importFiles, importFolders, locate } from '@/core/targets/copilot-harness/locate';
import { isError } from './folder';

/** Files as text, and those that could not be read. */
export type Given = {
  /** The name of the folder or ZIP. */
  name: string;
  files: OutputFile[];
  unreadable: { path: string; reason: string }[];
  /** How many files were not looked at, because they have nothing to do with Copilot. */
  ignored: number;
};

const MOST_FILES = 1000;
const MOST_BYTES = 1_000_000;
const TOO_LARGE = 'It is larger than 1 MB.';

const decoder = new TextDecoder('utf-8', { fatal: true });
function add(given: Given, path: string, bytes: Uint8Array) {
  if (given.files.length >= MOST_FILES) {
    throw new Error(`There are more than ${MOST_FILES} files. Choose only the .github folder.`);
  }
  if (bytes.length > MOST_BYTES) given.unreadable.push({ path, reason: TOO_LARGE });
  else {
    try {
      given.files.push({ path, content: decoder.decode(bytes) });
    } catch {
      given.unreadable.push({ path, reason: 'It is not a text file in UTF-8.' });
    }
  }
}

const nothing = (name: string): Given => ({ name, files: [], unreadable: [], ignored: 0 });

function readZip(name: string, bytes: Uint8Array): Given {
  const given = nothing(name.replace(/\.zip$/i, ''));
  const all: string[] = [];
  const large = new Set<string>();
  // Only the names first, so nothing large is unpacked.
  const wanted = (choose: (path: string, size: number) => boolean): Unzipped =>
    unzipSync(bytes, { filter: (file) => choose(file.name, file.originalSize) });
  try {
    wanted((path, size) => {
      if (!path.endsWith('/')) all.push(path);
      if (size > MOST_BYTES) large.add(path);
      return false;
    });
    const places = locate(all);
    given.ignored = all.length - places.size;
    for (const path of large) {
      if (places.has(path)) given.unreadable.push({ path, reason: TOO_LARGE });
    }
    const chosen = [...places.keys()].filter((path) => !large.has(path)).slice(0, MOST_FILES + 1);
    const unpack = new Set(chosen);
    const files = wanted((path) => unpack.has(path));
    for (const [path, content] of Object.entries(files)) add(given, path, content);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('There are more')) throw error;
    throw new Error(`${name} cannot be opened. It may be damaged or protected with a password.`);
  }
  return given;
}

/** Reads one ZIP, or any number of separate files. Folders come with their paths. */
export async function readFiles(chosen: File[]): Promise<Given> {
  const [first] = chosen;
  if (!first) return nothing('');
  if (chosen.length === 1 && /\.zip$/i.test(first.name)) {
    return readZip(first.name, new Uint8Array(await first.arrayBuffer()));
  }
  const byPath = new Map(chosen.map((file) => [file.webkitRelativePath || file.name, file]));
  const places = locate([...byPath.keys()]);
  const folder = first.webkitRelativePath.split('/')[0] ?? '';
  const given = { ...nothing(folder), ignored: byPath.size - places.size };
  for (const path of places.keys()) {
    const file = byPath.get(path);
    if (!file) continue;
    // The size is known before anything is read.
    if (file.size > MOST_BYTES) given.unreadable.push({ path, reason: TOO_LARGE });
    else add(given, path, new Uint8Array(await file.arrayBuffer()));
  }
  return given;
}

/** Looks only where Copilot files can be, so a large project is no problem. */
export async function readFolder(root: FileSystemDirectoryHandle): Promise<Given> {
  const given = nothing(root.name);
  const handles = new Map<string, FileSystemFileHandle>();
  const walk = async (folder: FileSystemDirectoryHandle, path: string, depth: number) => {
    for await (const entry of folder.values()) {
      const inside = `${path}${entry.name}`;
      if (entry.kind === 'file') handles.set(inside, entry as FileSystemFileHandle);
      else if (depth > 0) {
        await walk(entry as FileSystemDirectoryHandle, `${inside}/`, depth - 1);
      }
      if (handles.size > MOST_FILES) {
        throw new Error(`There are more than ${MOST_FILES} files. Choose only the .github folder.`);
      }
    }
  };
  const open = async (path: string) => {
    let folder = root;
    for (const name of path.split('/')) folder = await folder.getDirectoryHandle(name);
    return folder;
  };
  const ifThere = async (work: Promise<void>) => {
    try {
      await work;
    } catch (error) {
      if (!isError(error, 'NotFoundError') && !isError(error, 'TypeMismatchError')) throw error;
    }
  };
  // The project folder, or the .github folder itself.
  const inside = root.name === '.github' ? '' : '.github/';
  for (const path of importFolders) {
    const real = path.replace('.github/', inside);
    await ifThere(open(real).then((folder) => walk(folder, `${path}/`, 5)));
  }
  for (const path of importFiles) {
    const real = path.replace('.github/', inside);
    const [name = '', ...above] = real.split('/').reverse();
    const parent = above.reverse().join('/');
    const find = async () => {
      const folder = parent ? await open(parent) : root;
      handles.set(path, await folder.getFileHandle(name));
    };
    await ifThere(find());
  }
  const places = locate([...handles.keys()]);
  for (const path of places.keys()) {
    const file = await handles.get(path)?.getFile();
    if (!file) continue;
    if (file.size > MOST_BYTES) given.unreadable.push({ path, reason: TOO_LARGE });
    else add(given, path, new Uint8Array(await file.arrayBuffer()));
  }
  return given;
}
