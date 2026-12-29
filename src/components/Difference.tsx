import { useMemo } from 'react';
import { diffLines, shortDiff } from '@/core/export/diff';
import { cn } from '@/lib/utils';

export const code = 'rounded-control bg-raised p-3 font-mono text-note leading-[1.6]';

/** The lines that differ between two texts. `names` is what a screen reader calls the two. */
export function Difference(p: { before: string; after: string; names: [string, string] }) {
  const { before, after, names } = p;
  const rows = useMemo(() => shortDiff(diffLines(before, after)), [before, after]);
  return (
    <div className={cn(code, 'mt-1.5 max-h-60 overflow-auto')}>
      {rows.map((row, i) => {
        // Rows never move, so their place is their identity.
        const key = `${i}`;
        if (row.kind === 'gap') {
          return (
            <p key={key} className="text-muted">
              {row.count} unchanged line{row.count === 1 ? '' : 's'}
            </p>
          );
        }
        const [sign, say] = {
          same: [' ', ''],
          old: ['-', `${names[0]}: `],
          new: ['+', `${names[1]}: `],
        }[row.kind];
        return (
          <p
            key={key}
            className={cn(
              'break-words whitespace-pre-wrap',
              row.kind === 'same' && 'text-muted',
              row.kind === 'old' && 'line-through decoration-muted',
              row.kind === 'new' && 'font-semibold',
            )}
          >
            <span aria-hidden>{sign} </span>
            <span className="sr-only">{say}</span>
            {row.text}
          </p>
        );
      })}
    </div>
  );
}
