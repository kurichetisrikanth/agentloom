import { ArrowLeft } from 'lucide-react';
import { mainFlow } from '@/core/edit/flow';
import { useOpenFlow, useShown } from '@/state/project';
import { leaveSubflow } from '../canvas/commands';

/** Says which sub-flow is open, and leads back to the workflow it belongs to. */
export function Breadcrumb() {
  const isOpen = useOpenFlow((s) => s.flowId !== null);
  const name = useShown((project) => mainFlow(project).name);
  const main = useShown((project) => project.flows[1]?.name ?? '');
  if (!isOpen) return null;
  return (
    <nav
      aria-label="Breadcrumb"
      className="floating absolute top-(--top) left-1/2 z-10 -translate-x-1/2 p-1"
    >
      <ol className="flex items-center gap-1">
        <li>
          <button
            type="button"
            title="Back (Escape)"
            className="flex h-8 max-w-52 items-center gap-1.5 rounded-control px-2.5 hover:bg-raised"
            onClick={leaveSubflow}
          >
            <ArrowLeft size={15} aria-hidden className="shrink-0" />
            <span className="truncate">{main}</span>
          </button>
        </li>
        <li aria-hidden className="text-muted">
          /
        </li>
        <li aria-current="page" className="max-w-52 truncate px-2.5 font-semibold">
          {name}
        </li>
      </ol>
    </nav>
  );
}
