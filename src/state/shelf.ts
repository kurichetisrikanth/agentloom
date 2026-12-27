import { nanoid } from 'nanoid';
import { create } from 'zustand';
import type { ShelfKind } from '@/core/edit/shelf';
import { deleteShelved, listShelved, putShelved, type Shelved } from '@/storage/db';

/** The personal library: items that every project in this browser can use. */
export const useShelf = create<{ items: Shelved[] }>()(() => ({ items: [] }));

const byName = (a: Shelved, b: Shelved) => a.name.localeCompare(b.name);
export async function loadShelf() {
  useShelf.setState({ items: (await listShelved()).sort(byName) });
}

type NewItem = Pick<Shelved, 'name' | 'itemId' | 'document'> & { kind: ShelfKind };

/**
 * Saves an item. One of the same kind and name is replaced, and returned so that it can be put
 * back.
 */
export async function shelve(item: NewItem) {
  await loadShelf();
  const old = useShelf
    .getState()
    .items.find(({ kind, name }) => kind === item.kind && name === item.name);
  const row = { ...item, id: old?.id ?? nanoid() };
  await putShelved(row);
  await loadShelf();
  return { id: row.id, old };
}

export async function putBack(item: Shelved) {
  await putShelved(item);
  await loadShelf();
}

export async function unshelve(id: string) {
  await deleteShelved(id);
  await loadShelf();
}
