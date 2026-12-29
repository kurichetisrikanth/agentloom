import type { ReactNode } from 'react';
import { keepAsCopy, takeOther, useSave } from '@/state/autosave';
import { download } from './commands';

const action = 'shrink-0 font-semibold underline underline-offset-4';

function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="floating absolute top-(--top) left-1/2 z-20 flex w-max max-w-[min(680px,90vw)] -translate-x-1/2 items-center gap-4 px-5 py-3"
    >
      {children}
    </div>
  );
}

/** Shown only when work could be lost. */
export function SaveNotice() {
  const { status, loadErrors } = useSave();
  if (status === 'conflict') {
    return (
      <Notice>
        <p>This project was changed in another tab. Saving is paused here.</p>
        <button type="button" className={action} onClick={keepAsCopy}>
          Keep mine as a copy
        </button>
        <button type="button" className={action} onClick={takeOther}>
          Use the other version
        </button>
      </Notice>
    );
  }
  if (status === 'failed') {
    return (
      <Notice>
        <p>This browser is not saving your changes. Download the project to keep your work.</p>
        <button type="button" className={action} onClick={download}>
          Download
        </button>
      </Notice>
    );
  }
  if (loadErrors.length > 0) {
    return (
      <Notice>
        <p>Your last project could not be read, so it was left as it is. {loadErrors[0]}</p>
        <button
          type="button"
          className={action}
          onClick={() => useSave.setState({ loadErrors: [] })}
        >
          Close
        </button>
      </Notice>
    );
  }
  return null;
}
