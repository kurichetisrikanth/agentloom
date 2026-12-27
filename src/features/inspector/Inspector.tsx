import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { type At, find } from '@/core/edit/fields';
import { instructionIdOf, mainFlow } from '@/core/edit/flow';
import type { Project } from '@/core/model/project';
import { useCanvas } from '@/state/canvas';
import { useProject } from '@/state/project';
import { describeItem, labelOf } from '../canvas/describe';
import { items } from '../items';
import { Panel } from '../shell/Panel';
import { ChoiceForm, GateForm } from './branches';
import {
  AgentForm,
  InstructionForm,
  McpStepForm,
  PromptStepForm,
  ServerForm,
  SkillForm,
  WorkflowForm,
} from './forms';
import { UsedBy } from './UsedBy';

type Shown = { title: string; about?: string; form?: ReactNode; at?: At };

/** A library item on its own, without a step. */
function showItem(project: Project, at: At): Shown | null {
  const { id } = at;
  switch (at.list) {
    case 'agents': {
      const agent = find(project, { list: 'agents', id });
      return agent ? { title: 'Agent', form: <AgentForm key={id} agent={agent} />, at } : null;
    }
    case 'instructions': {
      const item = find(project, { list: 'instructions', id });
      return item
        ? { title: 'Instruction', form: <InstructionForm key={id} instruction={item} />, at }
        : null;
    }
    case 'skills': {
      const skill = find(project, { list: 'skills', id });
      return skill
        ? { title: items[skill.kind].label, form: <SkillForm key={id} skill={skill} />, at }
        : null;
    }
    case 'mcpServers': {
      const server = find(project, { list: 'mcpServers', id });
      return server
        ? { title: 'MCP server', form: <ServerForm key={id} server={server} />, at }
        : null;
    }
    default:
      return null;
  }
}

/** A step or card on the canvas. */
function showSelected(project: Project, canvasId: string): Shown | null {
  const instructionId = instructionIdOf(canvasId);
  if (instructionId) return showItem(project, { list: 'instructions', id: instructionId });
  const node = mainFlow(project).nodes.find((item) => item.id === canvasId);
  if (!node) return null;
  switch (node.type) {
    case 'start':
      return { title: 'Workflow', form: <WorkflowForm key={canvasId} /> };
    case 'end':
      return { title: 'End', about: 'The workflow ends here.' };
    case 'agent': {
      const agent = find(project, { list: 'agents', id: node.agentId });
      return agent
        ? {
            title: 'Agent',
            form: <AgentForm key={node.id} agent={agent} step={node} />,
            at: { list: 'agents', id: agent.id },
          }
        : null;
    }
    case 'skill': {
      const skill = find(project, { list: 'skills', id: node.skillId });
      return skill
        ? {
            title: items[skill.kind].label,
            form: <SkillForm key={node.id} skill={skill} stepId={node.id} />,
            at: { list: 'skills', id: skill.id },
          }
        : null;
    }
    case 'prompt':
      return { title: 'Prompt', form: <PromptStepForm key={node.id} step={node} /> };
    case 'decision':
    case 'ask':
      return { title: labelOf(node.type), form: <ChoiceForm key={node.id} step={node} /> };
    case 'gate':
      return { title: 'Approval gate', form: <GateForm key={node.id} step={node} /> };
    case 'mcp':
      return { title: 'MCP tool', form: <McpStepForm key={node.id} step={node} /> };
    default:
      return {
        title: labelOf(node.type),
        about: `${describeItem(project, canvasId)?.title} cannot be edited yet.`,
      };
  }
}

export function Inspector() {
  const project = useProject((s) => s.project);
  const nodes = useCanvas((s) => s.nodes);
  const item = useCanvas((s) => s.item);
  const [only] = nodes;
  const shown = item
    ? showItem(project, item)
    : nodes.length === 1 && only
      ? showSelected(project, only)
      : null;
  if (!shown) {
    return (
      <Panel name="inspector" title="Inspector">
        <p className="text-muted">
          {nodes.length > 1
            ? `${nodes.length} items selected.`
            : 'Select something to see it here.'}
        </p>
      </Panel>
    );
  }
  return (
    <Panel name="inspector" title={shown.title}>
      {item && only && (
        <button
          type="button"
          className="flex items-center gap-1.5 text-muted hover:text-text"
          onClick={() => useCanvas.setState({ item: null })}
        >
          <ArrowLeft size={15} aria-hidden /> Back to {describeItem(project, only)?.title}
        </button>
      )}
      {shown.about && <p className="text-muted">{shown.about}</p>}
      {shown.form}
      {shown.at && (
        <div className="mt-4">
          <UsedBy at={shown.at} />
        </div>
      )}
    </Panel>
  );
}
