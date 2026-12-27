import type { BuiltInTool } from '../../model/project.ts';

type Tool = { name: BuiltInTool; about: string; detail: string; risky?: boolean };

/** Built-in Copilot tools an agent can be given. Names come from docs/04-copilot-target-spec.md. */
export const builtInTools: Tool[] = [
  { name: 'read', about: 'Read files', detail: 'Opens files in the project. Changes nothing.' },
  {
    name: 'search',
    about: 'Search files and text',
    detail: 'Finds files and text in the project. Changes nothing.',
  },
  {
    name: 'edit',
    about: 'Create and change files',
    detail: 'Can create, change and delete files in the project.',
    risky: true,
  },
  {
    name: 'execute',
    about: 'Run terminal commands',
    detail: 'Can run any command you could run yourself.',
    risky: true,
  },
  {
    name: 'agent',
    about: 'Start other agents',
    detail: 'The agents it starts use their own tools, which may do more than this one can.',
  },
  { name: 'web', about: 'Fetch web pages', detail: 'Reads pages from the internet.' },
  { name: 'todo', about: 'Keep a task list', detail: 'Tracks its own progress on longer work.' },
];

/** Experimental: shows buttons for the next agent. See docs/04-copilot-target-spec.md. */
export const HANDOFF_TOOL = 'request_agent_handoff';
export const HANDOFF_SETTING = 'chat.agentHost.handoffs.enabled';
