/** Changes that solve a problem and can always be undone. See `src/core/edit/fixes.ts`. */
export type FixName =
  | 'file-name'
  | 'connect-end'
  | 'limit-loops'
  | 'split-agent'
  | 'safe-tools'
  | 'guided'
  | 'ask-gate'
  | 'delete-item'
  | 'delete-step'
  | 'default-model'
  | 'text-handoff'
  | 'enable-tools';

export type Problem = {
  /** A rule from docs/04-copilot-target-spec.md. */
  id: string;
  level: 'error' | 'warning' | 'info';
  message: string;
  /** The project item or step the problem is about. */
  itemId?: string;
  fixes?: FixName[];
};

export type OutputFile = { path: string; content: string };
