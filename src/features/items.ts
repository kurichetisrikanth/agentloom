import {
  BookOpen,
  Bot,
  FileText,
  GitFork,
  type LucideIcon,
  MessageCircleQuestion,
  Plug,
  ShieldCheck,
  Terminal,
  Workflow,
} from 'lucide-react';
import type { At } from '@/core/edit/fields';
import type { LibraryKind } from '@/core/edit/items';

export const itemKinds = [
  'agent',
  'instruction',
  'prompt',
  'skill',
  'mcp',
  'decision',
  'ask',
  'gate',
  'subflow',
] as const;
export type ItemKind = (typeof itemKinds)[number];

type ItemInfo = { label: string; icon: LucideIcon; about: string; use: string };

/** Every item type, in dock order. Keys 1 to 9 follow this order. */
export const items: Record<ItemKind, ItemInfo> = {
  agent: {
    label: 'Agent',
    icon: Bot,
    about: 'A specialist with its own role, instructions, skills and tools.',
    use: 'Place it on the canvas to add a step to the workflow.',
  },
  instruction: {
    label: 'Instruction',
    icon: FileText,
    about: 'Rules to follow, such as a coding style.',
    use: 'Attach it to an agent, or place it on the canvas for the whole project.',
  },
  prompt: {
    label: 'Prompt',
    icon: Terminal,
    about: 'Text you run on demand. It can contain variables.',
    use: 'Use it as a step, or attach it to an agent.',
  },
  skill: {
    label: 'Skill',
    icon: BookOpen,
    about: 'Know-how an agent can load when it needs it.',
    use: 'Attach it to an agent as knowledge, or use it as a step.',
  },
  mcp: {
    label: 'MCP tool',
    icon: Plug,
    about: 'A tool from an MCP server, entered by name.',
    use: 'Enable it on an agent, or use it as a step.',
  },
  decision: {
    label: 'Decision',
    icon: GitFork,
    about: 'Splits the workflow into 2 to 10 branches.',
    use: 'Place it after the step whose result it depends on.',
  },
  ask: {
    label: 'Ask user',
    icon: MessageCircleQuestion,
    about: 'Asks you a question and continues with your answer.',
    use: 'Place it wherever the workflow needs your choice.',
  },
  gate: {
    label: 'Gate',
    icon: ShieldCheck,
    about: 'Stops the workflow until you approve.',
    use: 'Place it on the line before work that needs approval.',
  },
  subflow: {
    label: 'Sub-flow',
    icon: Workflow,
    about: 'A smaller workflow used as one step.',
    use: 'Use it to reuse steps or to tidy a large workflow.',
  },
};

/** Item types that can be placed or attached so far. */
export const canAdd = (kind: ItemKind) =>
  ['agent', 'instruction', 'prompt', 'skill', 'mcp'].includes(kind);

/** The list of the project that holds items of a type. */
export const listFor: Record<LibraryKind, At['list']> = {
  agent: 'agents',
  instruction: 'instructions',
  prompt: 'skills',
  skill: 'skills',
  mcp: 'mcpServers',
};

export const hueOf = (kind: ItemKind) => (kind === 'gate' ? 'var(--gate-ink)' : `var(--${kind})`);
