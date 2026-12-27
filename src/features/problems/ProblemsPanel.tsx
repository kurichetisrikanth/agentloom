import { ChevronDown, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { useCompiled } from '@/state/compiled';
import { useUi } from '@/state/ui';
import { ProblemSection } from './ProblemList';
import { summaryOf } from './where';

/** The number of problems, which opens the list of all of them. */
export function ProblemsPanel() {
  const { problems, preview } = useCompiled();
  const open = useUi((s) => s.problems);
  const setOpen = useUi((s) => s.setProblems);
  if (preview.length === 0 && problems.length === 0) return null;
  const of = (level: string) => problems.filter((problem) => problem.level === level);
  const hasErrors = of('error').length > 0;
  const Icon = hasErrors ? CircleAlert : of('warning').length > 0 ? TriangleAlert : CircleCheck;
  return (
    <div className="grid justify-items-start gap-2">
      {open && (
        <section
          id="problems"
          aria-label="Problems"
          className="floating panel-in grid max-h-[min(50vh,480px)] w-[400px] origin-bottom-left gap-5 overflow-y-auto p-4"
        >
          {problems.length === 0 && <p>Nothing to fix. The files are ready to export.</p>}
          <ProblemSection title="Fix these before you export" problems={of('error')} />
          <ProblemSection title="Check these" problems={of('warning')} />
          <ProblemSection title="Good to know" problems={of('info')} />
        </section>
      )}
      <button
        type="button"
        id="open-problems"
        aria-expanded={open}
        aria-controls="problems"
        className="floating flex h-9 items-center gap-2 px-3.5 font-medium hover:bg-raised"
        onClick={() => setOpen(!open)}
      >
        <Icon size={16} aria-hidden className={hasErrors ? 'text-[var(--problem)]' : ''} />
        {summaryOf(problems) || 'No problems'}
        <ChevronDown size={14} aria-hidden className={open ? '' : 'rotate-180'} />
      </button>
    </div>
  );
}
