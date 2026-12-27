import type { Plan } from '../../compile/plan.ts';
import type { Project } from '../../model/project.ts';
import type { OutputFile } from '../../problems.ts';
import type { Target } from '../target.ts';
import { renderAgent } from './agents.ts';
import { coordinatorSlug, renderCoordinator } from './coordinator.ts';
import { renderInstructions } from './instructions.ts';
import { paths } from './paths.ts';
import { targetRules } from './rules.ts';
import { renderRunGuide } from './run-guide.ts';
import { renderSkill, renderWorkflowSkill } from './skills.ts';

function render(project: Project, plan: Plan): OutputFile[] {
  const files: OutputFile[] = [
    ...project.agents.map((agent) => ({
      path: paths.agent(agent.slug),
      content: renderAgent(project, agent, plan),
    })),
    ...project.skills
      .filter((skill) => !skill.existing)
      .map((skill) => ({ path: paths.skill(skill.slug), content: renderSkill(skill) })),
  ];
  if (plan.type === 'steps' && plan.flow.mode === 'command') {
    files.push({ path: paths.skill(plan.flow.slug), content: renderWorkflowSkill(plan) });
  }
  if (plan.type === 'steps' && plan.flow.mode === 'coordinated') {
    files.push({
      path: paths.agent(coordinatorSlug(plan.flow)),
      content: renderCoordinator(plan),
    });
  }
  files.push(...renderInstructions(project));
  if (files.length === 0) return [];
  return [...files, { path: paths.runGuide, content: renderRunGuide(project, plan, files) }];
}

export const copilotHarness: Target = { render, rules: targetRules };
