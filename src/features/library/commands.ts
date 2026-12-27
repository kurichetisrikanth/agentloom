import { toast } from 'sonner';
import { cardId } from '@/core/edit/flow';
import { placeInstructionProblem } from '@/core/edit/items';
import { pack, type ShelfKind } from '@/core/edit/shelf';
import { selectAndFocus } from '@/state/canvas';
import { currentProject, shownProject, takeFromShelf, typing } from '@/state/project';
import { putBack, shelve, unshelve } from '@/state/shelf';
import type { Shelved } from '@/storage/db';
import { addItem, notify } from '../canvas/commands';
import { placeProblem } from '../canvas/drop';

const failed = () => {
  toast.error('Your library could not be changed. This browser may be out of space.');
};

export async function saveToShelf(kind: ShelfKind, id: string, name: string) {
  try {
    const document = pack(currentProject(), id);
    const { id: saved, old } = await shelve({ kind, name, itemId: id, document });
    const undo = () => (old ? putBack(old) : unshelve(saved)).catch(failed);
    toast(old ? `${name} was updated in your library` : `${name} saved to your library`, {
      action: { label: 'Undo', onClick: undo },
    });
  } catch {
    failed();
  }
}

export async function deleteFromShelf(item: Shelved) {
  try {
    await unshelve(item.id);
    toast(`${item.name} deleted from your library`, {
      action: { label: 'Undo', onClick: () => putBack(item).catch(failed) },
    });
  } catch {
    failed();
  }
}

/** Adds an item to the project and to the canvas, as one undo step. */
export function addFromShelf({ kind, itemId, document, name }: Shelved) {
  const refused = placeProblem(kind);
  if (refused) return notify(refused);
  typing(`shelf:${crypto.randomUUID()}`, () => {
    const id = takeFromShelf(document, itemId);
    if (!id) return notify(`${name} cannot be read. It may come from a newer version.`);
    // An instruction for the whole project has a card already.
    if (kind === 'instruction' && placeInstructionProblem(shownProject(), id)) {
      return selectAndFocus(cardId(id));
    }
    addItem({ kind, id });
  });
}
