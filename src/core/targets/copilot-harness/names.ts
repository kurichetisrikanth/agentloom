import { type At, find } from '../../edit/fields.ts';
import { agentSchema, mcpServerSchema, type Project } from '../../model/project.ts';

const MAX_NAME = 64;

/** Copilot ignores a skill with an invalid name without saying so. */
export function commandNameProblem(slug: string): string | null {
  if (!/^[a-z0-9-]+$/.test(slug)) return 'Use only lowercase letters, numbers and hyphens.';
  return slug.length > MAX_NAME ? `Use at most ${MAX_NAME} characters.` : null;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Why an item cannot get this file name, or null when it can. */
export function fileNameProblem(project: Project, at: At, slug: string): string | null {
  if (!slug) return 'A file name is needed.';
  const isCommand = at.list === 'skills' || at.list === 'flows';
  if (isCommand) {
    const problem = commandNameProblem(slug);
    if (problem) return problem;
  } else if (!agentSchema.shape.slug.safeParse(slug).success) {
    return 'This cannot be used as a file name. Use letters, numbers and hyphens.';
  }
  const others: { id: string; slug: string }[] = isCommand
    ? [...project.skills, ...project.flows]
    : at.list === 'agents'
      ? project.agents
      : project.instructions;
  const self = find(project, at);
  return others.some((item) => item !== self && same(item.slug, slug))
    ? 'Another item already uses this name.'
    : null;
}

/** Why an MCP server cannot get this name, or null when it can. */
export function serverNameProblem(project: Project, id: string, name: string): string | null {
  if (!mcpServerSchema.shape.name.safeParse(name).success) {
    return 'Use one word without spaces or slashes.';
  }
  return project.mcpServers.some((server) => server.id !== id && same(server.name, name))
    ? 'Another server already has this name.'
    : null;
}
