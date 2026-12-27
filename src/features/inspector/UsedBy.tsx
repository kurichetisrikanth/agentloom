import { list } from '@/core/compile/markdown';
import type { At } from '@/core/edit/fields';
import { useProject } from '@/state/project';
import { usesOf } from './uses';

/** Says where an item is used, so a change to something shared is never a surprise. */
export function UsedBy({ at }: { at: At }) {
  const project = useProject((s) => s.project);
  const { names, shared } = usesOf(project, at);
  // An agent always has its own step, so only sharing is worth saying.
  if (names.length === 0 || (at.list === 'agents' && !shared)) return null;
  return (
    <p className="text-[12.5px] text-muted">
      Used by {list(names)}.{shared && ' A change here changes it everywhere.'}
    </p>
  );
}
