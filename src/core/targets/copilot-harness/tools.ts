import type { BuiltInTool } from '../../model/project.ts';

/** Built-in Copilot tools an agent can be given. Names come from docs/04-copilot-target-spec.md. */
export const builtInTools = [
  { name: 'read', about: 'Read files' },
  { name: 'search', about: 'Search files and text' },
  { name: 'edit', about: 'Create and change files' },
  { name: 'execute', about: 'Run terminal commands' },
  { name: 'agent', about: 'Start other agents' },
  { name: 'web', about: 'Fetch web pages' },
  { name: 'todo', about: 'Keep a task list' },
] as const satisfies { name: BuiltInTool; about: string }[];
