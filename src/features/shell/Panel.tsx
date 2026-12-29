import { PanelLeft, PanelRight, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { isFramed, type PanelName, useUi } from '@/state/ui';
import { IconButton } from './IconButton';
import { useDocked } from './theme';

/** A side panel that floats over the canvas, or docks beside it. */
export function Panel({
  name,
  title,
  children,
}: {
  name: PanelName;
  title: string;
  children: ReactNode;
}) {
  const docked = useDocked(name);
  const canFloat = useUi((s) => !isFramed(s.design));
  const setPanel = useUi((s) => s.setPanel);
  const left = name === 'library';
  const close = () => {
    setPanel(name, { open: false });
    // The button that opens the panel only exists while the panel is closed.
    requestAnimationFrame(() => document.getElementById(`open-${name}`)?.focus());
  };
  return (
    <aside
      id={name}
      aria-label={title}
      data-docked={docked}
      className={cn(
        'panel-in z-10 flex flex-col',
        left ? 'w-(--library)' : 'w-(--inspector)',
        left ? 'origin-top-left' : 'origin-top-right',
        docked
          ? cn('h-full shrink-0 border-line bg-surface', left ? 'border-r' : 'border-l')
          : cn(
              'floating absolute top-(--top)',
              // The inspector ends above the map, which moves up when the window is narrow.
              left
                ? 'left-4 max-h-[calc(100%-180px)]'
                : 'right-4 max-h-[calc(100%-332px)] @min-[1260px]:max-h-[calc(100%-248px)]',
            ),
      )}
    >
      <header className="flex items-center gap-1 px-4 pt-3 pb-2">
        <h2 className="mr-auto text-heading font-semibold">{title}</h2>
        {canFloat && (
          <IconButton
            label={docked ? `Float ${name}` : `Dock ${name}`}
            icon={left ? PanelLeft : PanelRight}
            aria-pressed={docked}
            onClick={() => setPanel(name, { docked: !docked })}
          />
        )}
        <IconButton label={`Close ${name}`} icon={X} onClick={close} />
      </header>
      <div className="overflow-y-auto px-4 pb-4">{children}</div>
    </aside>
  );
}
