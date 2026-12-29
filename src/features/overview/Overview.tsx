import { FileCode2, ImageDown, Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { renderOverview } from '@/core/overview/overview';
import { useCompiled } from '@/state/compiled';
import { useProject } from '@/state/project';
import { useUi } from '@/state/ui';
import { Switch } from '../inspector/fields';
import { secondary } from '../projects/ProjectDialogs';
import { useDark } from '../shell/theme';
import { loadFont, toScreen } from './document';
import { printPage, saveHtml, savePicture } from './exports';

const failed = () =>
  toast.error('This browser could not do that. Try the web page, or print it instead.');

/** Keys pressed in the page would stay there, so they are given to the app. */
function passKeysOn(frame: HTMLIFrameElement) {
  frame.contentDocument?.addEventListener('keydown', (event) => {
    if (!window.dispatchEvent(new KeyboardEvent('keydown', event))) event.preventDefault();
  });
}

/** Explains the workflow to someone who does not have the app. Nothing here changes the project. */
export function Overview() {
  const project = useProject((s) => s.project);
  const errors = useCompiled().problems.filter(({ level }) => level === 'error').length;
  const texts = useUi((s) => s.overviewTexts);
  const setTexts = useUi((s) => s.setOverviewTexts);
  const theme = useDark() ? 'dark' : 'light';
  const palette = useUi((s) => s.palette);
  const [font, setFont] = useState<string | null>(null);
  useEffect(() => {
    loadFont().then(setFont);
  }, []);
  const page = useMemo(() => renderOverview(project, { texts, errors }), [project, texts, errors]);
  const shown = useMemo(
    () => (page && font !== null ? toScreen(page, font, theme, palette) : ''),
    [page, font, theme, palette],
  );
  if (!page) {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="max-w-md text-balance">
          <h1 className="text-xl font-semibold">Nothing to show yet</h1>
          <p className="mt-1 text-muted">
            Add an agent in Design, and a readable summary of your workflow appears here.
          </p>
        </div>
      </div>
    );
  }
  // On paper and in a picture, nothing can be opened.
  const unfolded = () => renderOverview(project, { texts, errors, unfolded: true }) ?? page;
  const way = `${secondary} shrink-0`;
  return (
    <section
      aria-label="Overview"
      className="flex h-full flex-col pt-(--head) @max-[760px]:pt-(--head-narrow)"
    >
      <div className="mx-auto flex w-full max-w-[1080px] flex-wrap items-center gap-x-5 gap-y-2 px-6 pt-1 pb-6 @max-[760px]:px-4 *:max-w-full">
        <div className="mr-auto">
          <Switch
            label="Show instructions and tasks in full"
            about="Turn this off to share only names, steps and permissions."
            checked={texts}
            onChange={setTexts}
          />
        </div>
        <div className="flex flex-wrap gap-2 [&>button]:bg-surface [&>button]:shadow-(--depth)">
          <button
            type="button"
            className={way}
            onClick={() => saveHtml(project, page).catch(failed)}
          >
            <FileCode2 size={15} aria-hidden /> Web page
          </button>
          <button
            type="button"
            className={way}
            onClick={() => savePicture(project, unfolded(), theme, page.diagramWidth).catch(failed)}
          >
            <ImageDown size={15} aria-hidden /> Image
          </button>
          <button type="button" className={way} onClick={() => printPage(unfolded()).catch(failed)}>
            <Printer size={15} aria-hidden /> Print or PDF
          </button>
        </div>
        {page.hidden > 0 && (
          <p className="w-full rounded-control bg-raised px-4 py-2.5">
            <strong>
              {page.hidden} text{page.hidden === 1 ? '' : 's'} looked like a secret.
            </strong>{' '}
            That part is hidden here and in everything you save. Replace it with {'${NAME}'} in the
            project.
          </p>
        )}
      </div>
      <iframe
        title={`Overview of ${page.title}`}
        sandbox="allow-same-origin"
        srcDoc={shown}
        className="min-h-0 w-full flex-1"
        onLoad={(event) => passKeysOn(event.currentTarget)}
      />
    </section>
  );
}
