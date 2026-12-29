import { nanoid } from 'nanoid';
import { templates } from '@/core/templates/templates';
import { useUi } from '@/state/ui';
import { fit } from '../canvas/commands';
import { openTemplate } from '../projects/commands';

const modes = { command: 'One command', guided: 'Guided', coordinated: 'Coordinated' };
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Complete workflows to start from. Each one opens as a project of its own. */
export function Templates() {
  const setDialog = useUi((s) => s.setDialog);
  return (
    <>
      <p>A template opens as a new project. The project you have open is saved first.</p>
      <ul className="-mr-3 mt-4 grid max-h-[62vh] gap-2 overflow-y-auto p-0.5 pr-3">
        {templates.map(({ id, name, about, hint, project }) => {
          const [flow] = project.flows;
          const gates = flow?.nodes.filter(({ type }) => type === 'gate').length ?? 0;
          return (
            <li key={id}>
              <button
                type="button"
                className="grid w-full gap-1 rounded-control px-4 py-3 text-left outline outline-line hover:bg-raised"
                onClick={() => {
                  setDialog(null);
                  openTemplate({ ...structuredClone(project), id: nanoid() }).then(() => {
                    // The steps have a size only after they are drawn.
                    setTimeout(fit, 150);
                  });
                }}
              >
                <span className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-semibold">{name}</span>
                  <span className="text-label text-muted">
                    {[
                      flow && modes[flow.mode],
                      count(project.agents.length, 'agent'),
                      gates > 0 && count(gates, 'approval'),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </span>
                <span>{about}</span>
                <span className="text-muted">{hint}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
