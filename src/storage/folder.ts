import type { OutputFile } from '@/core/problems';

type PickerWindow = Window & {
  showDirectoryPicker?: (options: {
    mode: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
};

/** Only Chrome and Edge can open a folder like this. */
export const canPickFolder = () => 'showDirectoryPicker' in window;

export const isError = (error: unknown, name: string) =>
  error instanceof DOMException && error.name === name;

/** Lets the user choose a folder. Resolves with null if they cancel. */
export async function pickFolder(
  mode: 'read' | 'readwrite',
): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await (window as PickerWindow).showDirectoryPicker?.({ mode })) ?? null;
  } catch (error) {
    if (isError(error, 'AbortError')) return null;
    throw error;
  }
}

async function folderOf(root: FileSystemDirectoryHandle, path: string, create: boolean) {
  let folder = root;
  for (const name of path.split('/').slice(0, -1)) {
    folder = await folder.getDirectoryHandle(name, { create });
  }
  return { folder, name: path.split('/').at(-1) ?? '' };
}

/** The text of a file, or null if there is no such file. */
async function readText(root: FileSystemDirectoryHandle, path: string): Promise<string | null> {
  try {
    const { folder, name } = await folderOf(root, path, false);
    return await (await (await folder.getFileHandle(name)).getFile()).text();
  } catch (error) {
    if (isError(error, 'NotFoundError')) return null;
    throw error;
  }
}

const unix = (text: string) => text.replace(/\r\n/g, '\n');

/** A file to write, and what is in the folder now. */
export type Compared = OutputFile & { status: 'new' | 'same' | 'different'; now: string | null };

/** Compares the files with a folder. Reads only the paths of the files. */
export function compareFolder(root: FileSystemDirectoryHandle, files: OutputFile[]) {
  return Promise.all(
    files.map(async (file): Promise<Compared> => {
      const now = await readText(root, file.path);
      // Git on Windows changes line endings, which is not a real difference.
      const isSame = now !== null && unix(now) === unix(file.content);
      return { ...file, now, status: now === null ? 'new' : isSame ? 'same' : 'different' };
    }),
  );
}

/**
 * Writes files that were compared before. If any of them has changed since then, nothing is
 * written, because the user has not seen that version.
 */
export async function writeCompared(root: FileSystemDirectoryHandle, files: Compared[]) {
  for (const { path, now } of files) {
    if ((await readText(root, path)) !== now) {
      throw new Error(
        `${path} has changed since you looked. Nothing was written. Choose the folder again.`,
      );
    }
  }
  for (const { path, content } of files) {
    const { folder, name } = await folderOf(root, path, true);
    const writer = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await writer.write(content);
    await writer.close();
  }
}
