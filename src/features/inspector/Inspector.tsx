import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { type At, find } from '@/core/edit/fields';
import { instructionIdOf, mainFlow } from '@/core/edit/flow';
import { groupIdOf } from '@/core/edit/groups';
import type { Project } from '@/core/model/project';
import { useCanvas } from '@/state/canvas';
import { useCompiled } from '@/state/compiled';
import { isInSubflow, useShown } from '@/state/project';
import { describeItem, labelOf } from '../canvas/describe';
import { items } from '../items';
import { ProblemList } from '../problems/ProblemList';
import { problemsAt } from '../problems/where';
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
import { GroupForm, SubflowForm } from './parts';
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
    case 'flows': {
      const flow = find(project, { list: 'flows', id });
      return flow ? { title: 'Sub-flow', form: <SubflowForm key={id} flow={flow} />, at } : null;
    }
    default:
      return null;
  }
}

/** A step or card on the canvas. */
function showSelected(project: Project, canvasId: string): Shown | null {
  const instructionId = instructionIdOf(canvasId);
  if (instructionId) return showItem(project, { list: 'instructions', id: instructionId });
  const flow = mainFlow(project);
  const group = flow.groups.find((item) => item.id === groupIdOf(canvasId));
  if (group) return { title: 'Group', form: <GroupForm key={canvasId} group={group} /> };
  const node = flow.nodes.find((item) => item.id === canvasId);
  if (!node) return null;
  switch (node.type) {
    case 'start':
      return isInSubflow()
        ? showItem(project, { list: 'flows', id: flow.id })
        : { title: 'Workflow', form: <WorkflowForm key={canvasId} /> };
    case 'end':
      return {
        title: 'End',
        about: isInSubflow()
          ? 'The sub-flow ends here. The workflow continues after it.'
          : 'The workflow ends here.',
      };
    case 'subflow':
      return showItem(project, { list: 'flows', id: node.flowId });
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
  }
}

export function Inspector() {
  const project = useShown((shown) => shown);
  const nodes = useCanvas((s) => s.nodes);
  const item = useCanvas((s) => s.item);
  const { problems } = useCompiled();
  const [only] = nodes;
  const shown = item
    ? showItem(project, item)
    : nodes.length === 1 && only
      ? showSelected(project, only)
      : null;
  const found = item
    ? problems.filter(({ itemId, level }) => itemId === item.id && level !== 'info')
    : only
      ? problemsAt(project, only, problems)
      : [];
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
      {found.length > 0 && (
        <section aria-label="Problems here" className="mt-2 rounded-control bg-raised p-3">
          <ProblemList problems={found} here />
        </section>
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
