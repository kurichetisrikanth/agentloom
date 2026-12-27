import { mainFlow } from '@/core/edit/flow';
import {
  attachProblem,
  nounOf,
  placeInstructionProblem,
  type Source,
  type StepSource,
} from '@/core/edit/items';
import type { BuiltInTool, Project } from '@/core/model/project';
import type { Dragged, Over } from '@/state/canvas';
import { isInSubflow } from '@/state/project';
import { type ItemKind, isStepKind, items } from '../items';

/** What a drop here would do, or why it is not possible. */
export type Drop =
  | { ok: true; text: string; action: 'step'; source: StepSource; edgeId?: string }
  | { ok: true; text: string; action: 'place'; id?: string }
  | { ok: true; text: string; action: 'attach'; agentId: string; source: Source }
  | { ok: true; text: string; action: 'tool'; agentId: string; tool: BuiltInTool }
  | { ok: false; text: string };

const no = (text: string): Drop => ({ ok: false, text });

export function isSource(dragged: Dragged): dragged is Source {
  return ['agent', 'instruction', 'prompt', 'skill', 'mcp'].includes(dragged.kind);
}

function checkTool(project: Project, tool: BuiltInTool, over: Exclude<Over, null>): Drop {
  const node =
    over.type === 'node' ? mainFlow(project).nodes.find((item) => item.id === over.id) : undefined;
  const agent = node?.type === 'agent' && project.agents.find((item) => item.id === node.agentId);
  if (!agent) return no('Drop a tool on an agent.');
  if (agent.tools.includes(tool)) return no(`${agent.name} already has ${tool}.`);
  const text = `Let ${agent.name} use ${tool}`;
  return { ok: true, text, action: 'tool', agentId: agent.id, tool };
}

/** Why an item cannot be placed in the workflow that is on the canvas, or null when it can. */
export function placeProblem(kind: ItemKind): string | null {
  if (!isInSubflow()) return null;
  if (kind === 'subflow') return 'A sub-flow cannot contain another sub-flow.';
  return kind === 'instruction'
    ? 'Drop an instruction on an agent. One for the whole project belongs in the main workflow.'
    : null;
}

/** Decisions, questions, gates and sub-flows are only steps. They cannot be attached. */
function checkLogic(
  { kind, id }: Extract<Dragged, { kind: ItemKind }>,
  over: Exclude<Over, null>,
): Drop {
  const label = items[kind].label;
  const problem = placeProblem(kind);
  if (problem) return no(problem);
  if (!isStepKind(kind)) return no(`${label} is not a step.`);
  if (over.type === 'node') return no(`${label} is a step. Drop it on a line or on empty canvas.`);
  const source = { kind, ...(id && { id }) };
  if (over.type === 'edge') {
    return {
      ok: true,
      text: `Insert ${items[kind].insert} here`,
      action: 'step',
      source,
      edgeId: over.id,
    };
  }
  return {
    ok: true,
    text: 'Add as a step. Drop it on a line to insert it.',
    action: 'step',
    source,
  };
}

export function checkDrop(project: Project, dragged: Dragged, over: Exclude<Over, null>): Drop {
  if (dragged.kind === 'tool') return checkTool(project, dragged.id, over);
  if (!isSource(dragged)) return checkLogic(dragged, over);
  const { kind, id } = dragged;
  const source = { kind, ...(id && { id }) };
  const name = nounOf(kind);

  if (over.type === 'node') {
    const node = mainFlow(project).nodes.find((item) => item.id === over.id);
    if (kind === 'agent') return no('Drop an agent on empty canvas or on a line.');
    if (node?.type !== 'agent') return no(`Only agents can carry ${name}s.`);
    const problem = attachProblem(project, node.agentId, source);
    if (problem) return no(problem);
    const agent = project.agents.find((item) => item.id === node.agentId);
    return {
      ok: true,
      text: `Attach to ${agent?.name}`,
      action: 'attach',
      agentId: node.agentId,
      source,
    };
  }
  if (kind === 'instruction') {
    if (over.type === 'edge') return no('An instruction is not a step. Drop it on an agent.');
    const problem = placeProblem(kind) ?? placeInstructionProblem(project, id);
    if (problem) return no(problem);
    return {
      ok: true,
      text: 'Use for the whole project. Drop it on an agent to attach it.',
      action: 'place',
      ...(id && { id }),
    };
  }
  const step = { kind, ...(id && { id }) };
  if (over.type === 'edge') {
    return {
      ok: true,
      text: `Insert ${items[kind].insert} here`,
      action: 'step',
      source: step,
      edgeId: over.id,
    };
  }
  const hint = kind === 'agent' ? 'a line to insert it' : 'an agent to attach it';
  return {
    ok: true,
    text: `Add as a step. Drop it on ${hint}.`,
    action: 'step',
    source: step,
  };
}
