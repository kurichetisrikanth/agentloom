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
import type { ItemKind } from './directions';

export type Attachment = { kind: ItemKind; label: string };
export type SampleAgent = { name: string; description: string; items: Attachment[] };

export const icons: Record<ItemKind | 'gate', LucideIcon> = {
  agent: Bot,
  instruction: FileText,
  prompt: Terminal,
  skill: BookOpen,
  tool: Plug,
  decision: GitFork,
  ask: MessageCircleQuestion,
  subflow: Workflow,
  gate: ShieldCheck,
};

export const kindNames: Record<ItemKind, string> = {
  agent: 'Agent',
  instruction: 'Instruction',
  prompt: 'Prompt',
  skill: 'Skill',
  tool: 'Tools',
  decision: 'Decision',
  ask: 'Ask user',
  subflow: 'Sub-flow',
};

export const planner: SampleAgent = {
  name: 'Planner',
  description: 'Turns a request into a short plan',
  items: [
    { kind: 'instruction', label: 'Planning rules' },
    { kind: 'tool', label: 'read, search' },
  ],
};

export const implementer: SampleAgent = {
  name: 'Implementer',
  description: 'Makes the change and adds tests',
  items: [
    { kind: 'instruction', label: 'Coding style' },
    { kind: 'skill', label: 'Write tests' },
    { kind: 'tool', label: 'edit, execute' },
  ],
};

export const dockItems: { kind: ItemKind | 'gate'; label: string }[] = [
  { kind: 'agent', label: 'Agent' },
  { kind: 'instruction', label: 'Instruction' },
  { kind: 'prompt', label: 'Prompt' },
  { kind: 'skill', label: 'Skill' },
  { kind: 'tool', label: 'MCP tool' },
  { kind: 'decision', label: 'Decision' },
  { kind: 'ask', label: 'Ask user' },
  { kind: 'gate', label: 'Gate' },
  { kind: 'subflow', label: 'Sub-flow' },
];
