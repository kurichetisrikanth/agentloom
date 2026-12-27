import { Trash2 } from 'lucide-react';
import { useEffect } from 'react';
import { loadShelf, useShelf } from '@/state/shelf';
import { hueOf, items } from '../items';
import { IconButton } from '../shell/IconButton';
import { addFromShelf, deleteFromShelf } from './commands';
import { headings } from './Library';

/** Items saved from any project. Adding one makes a copy, so later changes stay apart. */
export function MyLibrary() {
  const all = useShelf((s) => s.items);
  useEffect(() => {
    loadShelf().catch(() => {});
  }, []);
  if (all.length === 0) {
    return (
      <p className="text-muted">
        Nothing saved yet. Save an item of this project with its bookmark button, and it is here for
        every project in this browser.
      </p>
    );
  }
  return (
    <>
      <p className="text-[12.5px] text-muted">
        Adding an item makes a copy. Later changes to it stay in that project.
      </p>
      {headings.map(([kind, heading]) => {
        const entries = all.filter((item) => item.kind === kind);
        const Icon = items[kind].icon;
        if (entries.length === 0) return null;
        return (
          <section key={kind} className="mt-4">
            <h3 className="px-2 pb-1 text-[13px] text-muted">{heading}</h3>
            <ul>
              {entries.map((item) => (
                <li key={item.id} className="group relative">
                  <button
                    type="button"
                    title="Press to add a copy to this project"
                    className="flex w-full items-center gap-2.5 rounded-xl py-1.5 pr-10 pl-2 text-left hover:bg-raised"
                    onClick={() => addFromShelf(item)}
                  >
                    <Icon
                      size={17}
                      aria-hidden
                      className="shrink-0"
                      style={{ color: hueOf(kind) }}
                    />
                    <span className="truncate font-medium">{item.name}</span>
                  </button>
                  <IconButton
                    label={`Delete ${item.name} from my library`}
                    icon={Trash2}
                    className="absolute top-0.5 right-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => deleteFromShelf(item)}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
