import { startOf } from '@/core/edit/flow';
import { select } from '@/state/canvas';
import { showFlow, shownProject } from '@/state/project';
import { useUi } from '@/state/ui';

/** Opens the inspector if needed and goes to its first field. */
export function focusInspector() {
  // The inspector belongs to Design.
  useUi.getState().setView('design');
  useUi.getState().setPanel('inspector', { open: true });
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLElement>(
        '#inspector :is(input, textarea, select, [role="switch"]):not(:disabled)',
      )
      ?.focus(),
  );
}

/** The workflow's own fields belong to Start. */
export function editWorkflow() {
  showFlow(null);
  select([startOf(shownProject())]);
  focusInspector();
}
