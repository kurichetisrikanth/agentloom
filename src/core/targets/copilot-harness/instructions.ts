import { blocks, section } from '../../compile/markdown.ts';
import type { Project } from '../../model/project.ts';
import type { OutputFile } from '../../problems.ts';
import { withFrontmatter } from './frontmatter.ts';
import { paths } from './paths.ts';

const markerName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'project';

export function renderInstructions(project: Project): OutputFile[] {
  const files: OutputFile[] = [];
  const shared: string[] = [];
  for (const { slug, title, body, scope } of project.instructions) {
    if (scope.type === 'files') {
      files.push({
        path: paths.instruction(slug),
        content: withFrontmatter({ applyTo: scope.applyTo }, body),
      });
    }
    if (scope.type === 'repository') shared.push(section(`## ${title}`, body));
  }
  const text = blocks(...shared);
  if (text) {
    const name = markerName(project.name);
    files.push({
      path: paths.merge,
      content: `<!-- agentloom:start ${name} -->\n${text}\n<!-- agentloom:end ${name} -->\n`,
    });
  }
  return files;
}
