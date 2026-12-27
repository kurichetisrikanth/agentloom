import { ReactFlowProvider } from '@xyflow/react';
import { Import, LayoutTemplate, Sparkles } from 'lucide-react';
import { Tabs } from 'radix-ui';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import { setAi } from '@/state/ai';
import { useSave } from '@/state/autosave';
import { canvasIds, useCanvas } from '@/state/canvas';
import { useOpenFlow, useProject, useShown } from '@/state/project';
import { useUi, type View } from '@/state/ui';
import { Canvas, MapAndZoom } from '../canvas/Canvas';
import { Picker } from '../canvas/Picker';
import { Dock } from '../dock/Dock';
import { FilesView } from '../files/FilesView';
import { Inspector } from '../inspector/Inspector';
import { Library } from '../library/Library';
import { ProblemsPanel } from '../problems/ProblemsPanel';
import { SaveNotice } from '../projects/SaveNotice';
import { Breadcrumb } from './Breadcrumb';
import { Dialogs } from './Dialogs';
import { useShortcuts } from './shortcuts';
import { OpenPanel, TopBar } from './TopBar';

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      <div className="max-w-md text-center text-balance">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-1 text-muted">{children}</p>
      </div>
    </div>
  );
}

const start = 'floating flex h-9 items-center gap-2 px-3.5 font-medium text-text hover:bg-raised';

export function Shell() {
  useShortcuts();
  const { view, setView, focusMode, setFocusMode, library, inspector, setDialog } = useUi();
  const tools = view === 'design' && !focusMode;
  const projectId = useProject((s) => s.project.id);
  const openFlow = useOpenFlow((s) => s.flowId);
  const isEmpty = useShown((project) => canvasIds(project).length <= 2);
  const ready = useSave((s) => s.ready);
  // Appears with a selection. When docked it stays, so the canvas does not jump.
  const hasSelection = useCanvas((s) => s.nodes.length > 0 || s.item !== null);
  if (!ready) return null;
  return (
    <ReactFlowProvider>
      <Tabs.Root
        value={focusMode ? 'design' : view}
        onValueChange={(next) => setView(next as View)}
        className="flex h-full overflow-hidden"
      >
        {tools && library.open && library.docked && <Library />}
        <main className="@container relative min-w-0 flex-1">
          {!focusMode && <TopBar />}
          <SaveNotice />
          <Tabs.Content value="design" className="absolute inset-0" tabIndex={-1}>
            <Canvas key={`${projectId} ${openFlow}`} />
            <Breadcrumb />
            {!focusMode && isEmpty && (
              <div className="pointer-events-none absolute inset-x-0 top-[62%] grid justify-items-center gap-3 text-muted">
                <p>
                  Press <kbd className="font-mono text-text">1</kbd> or drag an agent onto the line
                  to add the first step.
                </p>
                {openFlow === null && (
                  <div className="flex items-center gap-2 *:pointer-events-auto">
                    <button
                      type="button"
                      className={start}
                      onClick={() => {
                        setAi({ kind: 'create' });
                        setDialog('ai');
                      }}
                    >
                      <Sparkles size={16} aria-hidden /> Describe a goal
                    </button>
                    <button type="button" className={start} onClick={() => setDialog('templates')}>
                      <LayoutTemplate size={16} aria-hidden /> Start from a template
                    </button>
                    <button type="button" className={start} onClick={() => setDialog('import')}>
                      <Import size={16} aria-hidden /> Import Copilot files
                    </button>
                  </div>
                )}
              </div>
            )}
          </Tabs.Content>
          <Tabs.Content value="files" className="absolute inset-0 flex" tabIndex={-1}>
            <div className="relative min-w-0 flex-1">
              <Canvas key={`${projectId} ${openFlow}`} />
              <Breadcrumb />
              <div className="absolute bottom-7 left-4 z-10">
                <ProblemsPanel />
              </div>
            </div>
            <div className="w-[56%] max-w-[920px] min-w-0">
              <FilesView />
            </div>
          </Tabs.Content>
          <Tabs.Content value="overview" className="absolute inset-0">
            <Empty title="Nothing to show yet">
              A readable summary of your workflow will appear here.
            </Empty>
          </Tabs.Content>
          {tools && (
            <>
              <div className="absolute top-[72px] left-4 z-10">
                <OpenPanel name="library">Library</OpenPanel>
              </div>
              <div className="absolute top-[72px] right-4 z-10">
                {hasSelection && <OpenPanel name="inspector">Inspector</OpenPanel>}
              </div>
              {library.open && !library.docked && <Library />}
              {hasSelection && inspector.open && !inspector.docked && <Inspector />}
              <div className="pointer-events-none absolute inset-x-4 bottom-4 z-10 flex justify-center *:pointer-events-auto">
                <Dock />
              </div>
              <div className="absolute bottom-[100px] left-4 z-10 @min-[1400px]:bottom-7">
                <ProblemsPanel />
              </div>
              <div className="absolute right-4 bottom-[100px] @min-[1260px]:bottom-4">
                <MapAndZoom />
              </div>
            </>
          )}
          {focusMode && (
            <button
              type="button"
              className="floating absolute bottom-4 left-4 z-10 h-9 px-3.5 text-muted hover:text-text"
              onClick={() => setFocusMode(false)}
            >
              Leave focus mode <kbd className="ml-1 font-mono text-[12px]">Esc</kbd>
            </button>
          )}
        </main>
        {tools && inspector.open && inspector.docked && <Inspector />}
      </Tabs.Root>
      <Dialogs />
      <Picker />
      <Toaster
        position="bottom-center"
        offset={{ bottom: 104 }}
        style={{ fontFamily: 'inherit' }}
        duration={5000}
        toastOptions={{
          unstyled: true,
          classNames: {
            toast: 'floating flex w-max max-w-[90vw] items-center gap-4 px-4 py-2.5',
            description: 'text-[13px] text-muted',
            actionButton: 'font-semibold underline underline-offset-4',
          },
        }}
      />
    </ReactFlowProvider>
  );
}
