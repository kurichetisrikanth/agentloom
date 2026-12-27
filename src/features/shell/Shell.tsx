import { ReactFlowProvider } from '@xyflow/react';
import { Tabs } from 'radix-ui';
import type { ReactNode } from 'react';
import { useUi, type View } from '@/state/ui';
import { Canvas, ZoomBar } from '../canvas/Canvas';
import { Dock } from '../dock/Dock';
import { Inspector } from '../inspector/Inspector';
import { Library } from '../library/Library';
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

export function Shell() {
  useShortcuts();
  const { view, setView, focusMode, setFocusMode, library, inspector } = useUi();
  const tools = view === 'design' && !focusMode;
  return (
    <ReactFlowProvider>
      <Tabs.Root
        value={focusMode ? 'design' : view}
        onValueChange={(next) => setView(next as View)}
        className="flex h-full overflow-hidden"
      >
        {tools && library.open && library.docked && <Library />}
        <main className="relative min-w-0 flex-1">
          {!focusMode && <TopBar />}
          <Tabs.Content value="design" className="absolute inset-0" tabIndex={-1}>
            <Canvas />
            {!focusMode && (
              <Empty title="This workflow is empty">
                Choose an item in the dock below to see what you can build with.
              </Empty>
            )}
          </Tabs.Content>
          <Tabs.Content value="files" className="absolute inset-0">
            <Empty title="No files yet">
              The files for your project will appear here as you design.
            </Empty>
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
                <OpenPanel name="inspector">Inspector</OpenPanel>
              </div>
              {library.open && !library.docked && <Library />}
              {inspector.open && !inspector.docked && <Inspector />}
              <div className="pointer-events-none absolute inset-x-4 bottom-4 z-10 flex flex-wrap-reverse items-end justify-center gap-3 *:pointer-events-auto">
                <Dock />
                <ZoomBar />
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
    </ReactFlowProvider>
  );
}
