import { Dexie, type Table } from 'dexie';
import type { ShelfKind } from '@/core/edit/shelf';
import { type ParseResult, parseProject } from '@/core/model/parse';
import type { Project } from '@/core/model/project';

type Row = { id: string; name: string; updatedAt: number; revision: number; document: unknown };
/** An item of the personal library, packed as a small project. */
export type Shelved = {
  id: string;
  kind: ShelfKind;
  name: string;
  /** Which item of the packed project it is. */
  itemId: string;
  document: unknown;
};
export type ProjectInfo = Omit<Row, 'document' | 'revision'>;

class Database extends Dexie {
  projects!: Table<Row, string>;
  library!: Table<Shelved, string>;
  constructor() {
    super('agentloom');
    this.version(1).stores({ projects: 'id, updatedAt' });
    this.version(2).stores({ library: 'id' });
  }
}
const db = new Database();

export async function listProjects(): Promise<ProjectInfo[]> {
  const rows = await db.projects.orderBy('updatedAt').reverse().toArray();
  return rows.map(({ id, name, updatedAt }) => ({ id, name, updatedAt }));
}

export async function loadProject(
  id: string,
): Promise<{ result: ParseResult; revision: number } | null> {
  const row = await db.projects.get(id);
  return row ? { result: parseProject(row.document), revision: row.revision } : null;
}

/**
 * Saves only if nobody else has saved since `revision`, which is 0 for a project that is not
 * stored yet. Returns the new revision, or null if another tab was first.
 */
export function saveProject(project: Project, revision: number): Promise<number | null> {
  return db.transaction('rw', db.projects, async () => {
    const stored = await db.projects.get(project.id);
    if ((stored?.revision ?? 0) !== revision) return null;
    const next = revision + 1;
    await db.projects.put({
      id: project.id,
      name: project.name,
      updatedAt: Date.now(),
      revision: next,
      document: project,
    });
    return next;
  });
}

export const deleteProject = (id: string) => db.projects.delete(id);

export const listShelved = () => db.library.toArray();
export const putShelved = (item: Shelved) => db.library.put(item);
export const deleteShelved = (id: string) => db.library.delete(id);
