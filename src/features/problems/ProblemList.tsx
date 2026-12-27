import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { fixLabels } from '@/core/edit/fixes';
import type { Problem } from '@/core/problems';
import { useUi } from '@/state/ui';
import { fixProblem, goTo } from '../canvas/commands';
import { linkButton } from '../inspector/fields';

const icons = { error: CircleAlert, warning: TriangleAlert, info: Info };

function show(itemId: string) {
  useUi.getState().setDialog(null);
  // After an open dialog has closed and given focus back.
  setTimeout(() => goTo(itemId));
}

/** Problems with what to do about them. `here` leaves out the button that leads to the item. */
export function ProblemList({ problems, here }: { problems: Problem[]; here?: boolean }) {
  return (
    <ul className="grid gap-2.5">
      {problems.map(({ id, level, message, itemId, fixes = [] }) => {
        const Icon = icons[level];
        return (
          <li key={`${id}-${itemId}-${message}`} className="flex gap-2.5">
            <Icon
              size={16}
              role="img"
              aria-label={level === 'error' ? 'Error' : level === 'warning' ? 'Warning' : 'Hint'}
              className={`mt-0.5 shrink-0 ${level === 'error' ? 'text-[var(--problem)]' : 'text-muted'}`}
            />
            <div className="min-w-0">
              <p className="break-words">{message}</p>
              {itemId && (!here || fixes.length > 0) && (
                <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1">
                  {fixes.map((fix) => (
                    <button
                      key={fix}
                      type="button"
                      className={linkButton}
                      onClick={() => fixProblem(fix, itemId)}
                    >
                      {fixLabels[fix]}
                    </button>
                  ))}
                  {!here && (
                    <button
                      type="button"
                      className={`${linkButton} text-muted`}
                      aria-label={`Show: ${message}`}
                      onClick={() => show(itemId)}
                    >
                      Show
                    </button>
                  )}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ProblemSection({ title, problems }: { title: string; problems: Problem[] }) {
  if (problems.length === 0) return null;
  return (
    <section>
      <h3 className="mb-1.5 font-semibold">{title}</h3>
      <ProblemList problems={problems} />
    </section>
  );
}
