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
import type { LibraryKind, StepKind } from '@/core/edit/items';
import type { Project } from '@/core/model/project';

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

type ItemInfo = {
  label: string;
  /** In "Insert a decision here". */
  insert: string;
  icon: LucideIcon;
  about: string;
  use: string;
};

/** Every item type, in dock order. Keys 1 to 9 follow this order. */
export const items: Record<ItemKind, ItemInfo> = {
  agent: {
    label: 'Agent',
    insert: 'the agent',
    icon: Bot,
    about: 'A specialist with its own role, instructions, skills and tools.',
    use: 'Place it on the canvas to add a step to the workflow.',
  },
  instruction: {
    label: 'Instruction',
    insert: 'the instruction',
    icon: FileText,
    about: 'Rules to follow, such as a coding style.',
    use: 'Attach it to an agent, or place it on the canvas for the whole project.',
  },
  prompt: {
    label: 'Prompt',
    insert: 'the prompt',
    icon: Terminal,
    about: 'Text you run on demand. It can contain variables.',
    use: 'Use it as a step, or attach it to an agent.',
  },
  skill: {
    label: 'Skill',
    insert: 'the skill',
    icon: BookOpen,
    about: 'Know-how an agent can load when it needs it.',
    use: 'Attach it to an agent as knowledge, or use it as a step.',
  },
  mcp: {
    label: 'MCP tool',
    insert: 'the MCP tool',
    icon: Plug,
    about: 'A tool from an MCP server, entered by name.',
    use: 'Enable it on an agent, or use it as a step.',
  },
  decision: {
    label: 'Decision',
    insert: 'the decision',
    icon: GitFork,
    about: 'Splits the workflow into 2 to 10 branches.',
    use: 'Place it after the step whose result it depends on.',
  },
  ask: {
    label: 'Ask user',
    insert: 'the question',
    icon: MessageCircleQuestion,
    about: 'Asks you a question and continues with your answer.',
    use: 'Place it wherever the workflow needs your choice.',
  },
  gate: {
    label: 'Gate',
    insert: 'the gate',
    icon: ShieldCheck,
    about: 'Stops the workflow until you approve.',
    use: 'Place it on the line before work that needs approval.',
  },
  subflow: {
    label: 'Sub-flow',
    insert: 'the sub-flow',
    icon: Workflow,
    about: 'A smaller workflow used as one step.',
    use: 'Use it to reuse steps or to tidy a large workflow.',
  },
};

export const isStepKind = (kind: ItemKind): kind is StepKind => kind !== 'instruction';

/** The main workflow comes first. Used only while it is on the canvas, or with the whole project. */
export const subflowsOf = (project: Project) => project.flows.slice(1);

/** The list of the project that holds items of a type. */
export const listFor: Record<LibraryKind | 'subflow', At['list']> = {
  agent: 'agents',
  instruction: 'instructions',
  prompt: 'skills',
  skill: 'skills',
  mcp: 'mcpServers',
  subflow: 'flows',
};

export const hueOf = (kind: ItemKind) => (kind === 'gate' ? 'var(--gate-ink)' : `var(--${kind})`);
