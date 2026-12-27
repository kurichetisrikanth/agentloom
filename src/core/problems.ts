export type Problem = {
  /** A rule from docs/04-copilot-target-spec.md, or LATER for something not exported yet. */
  id: string;
  level: 'error' | 'warning' | 'info';
  message: string;
  /** The project item or step the problem is about. */
  itemId?: string;
};

export type OutputFile = { path: string; content: string };
