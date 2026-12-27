import type { LinkedFile } from '../../compile/linked.ts';
import type { Plan } from '../../compile/plan.ts';
import type { Project } from '../../model/project.ts';
import type { Target } from '../target.ts';
import { renderAgent } from './agents.ts';
import { renderCoordinator } from './coordinator.ts';
import { explain } from './explain.ts';
import { renderInstructions } from './instructions.ts';
import { renderMcp } from './mcp.ts';
import { targetRules } from './rules.ts';
import { renderRunGuide } from './run-guide.ts';
import { runSteps } from './run-steps.ts';
import { renderSkill, renderWorkflowSkill } from './skills.ts';

function render(project: Project, plan: Plan): LinkedFile[] {
  const files: LinkedFile[] = [
    ...project.agents.map((agent) => renderAgent(project, agent, plan)),
    ...project.skills.filter((skill) => !skill.existing).map(renderSkill),
  ];
  if (plan.type === 'steps' && plan.flow.mode === 'command') files.push(renderWorkflowSkill(plan));
  if (plan.type === 'steps' && plan.flow.mode === 'coordinated')
    files.push(renderCoordinator(plan));
  files.push(...renderInstructions(project), ...renderMcp(project));
  if (files.length === 0) return [];
  return [...files, renderRunGuide(project, plan, files)];
}

export const copilotHarness: Target = { render, rules: targetRules, steps: runSteps, explain };
