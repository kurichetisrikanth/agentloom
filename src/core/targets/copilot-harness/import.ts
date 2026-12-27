import { compile } from '../../compile/compile.ts';
import type { LinkedFile } from '../../compile/linked.ts';
import { clean } from '../../compile/markdown.ts';
import { planWorkflow } from '../../compile/plan.ts';
import { type At, find, update } from '../../edit/fields.ts';
import { inFlow, type NewId } from '../../edit/flow.ts';
import { newProject } from '../../edit/items.ts';
import { slugify, unique } from '../../edit/names.ts';
import { parseProject } from '../../model/parse.ts';
import {
  type Agent,
  agentSchema,
  type Extra,
  type Instruction,
  type Project,
  type Skill,
} from '../../model/project.ts';
import type { OutputFile } from '../../problems.ts';
import { agentBody, placeOf } from './agents.ts';
import { endMarker, markerName, startMarker } from './instructions.ts';
import { locate, type Place, PROJECT_FILE } from './locate.ts';
import { paths } from './paths.ts';
import {
  type AgentFile,
  readAgent,
  readInstruction,
  readPrompt,
  readServers,
  readSkill,
  type SkillFile,
  withoutAsk,
} from './read-files.ts';
import {
  agentParts,
  FileProblem,
  joinParts,
  type Parts,
  type Titled,
  titledParts,
} from './read-markdown.ts';
import { FOLLOW } from './skills.ts';
import { HANDOFF_TOOL } from './tools.ts';

export type Found = {
  /** As it was given, which is also how the user chooses to leave it out. */
  path: string;
  status:
    | 'new'
    /** The project has this file with other text. */
    | 'changed'
    | 'same'
    /** Nothing was taken from it, for the reason in `notes`. */
    | 'left'
    /** It is broken, for the reason in `notes`. */
    | 'failed';
  /** An older kind of file that became something else. */
  converted?: boolean;
  /** The user chose not to take it. */
  skipped?: boolean;
  /** What it became, such as "Agent". */
  kind?: string;
  notes: string[];
  /** What the project says now, and what the file says. */
  change?: { before: string; after: string };
  /** Lines that could not be taken: what the next export writes, and what the file says. */
  rest?: { before: string; after: string };
};

export type ImportResult = {
  project: Project;
  /** `file` means that the project file was used, so the workflow is complete. */
  from: 'file' | 'open' | 'new';
  found: Found[];
  /** Files that the project would write, but that were not among those given. */
  missing: string[];
};

export type ImportOptions = {
  /** Change this project. Without it, a new one is made. */
  into?: Project | undefined;
  /** What to call a new project. */
  name?: string;
  /** Paths the user does not want. */
  skip?: ReadonlySet<string>;
  newId: NewId;
};

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const unix = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
/** "release-notes" becomes "Release notes". */
const titleFrom = (slug: string) => {
  const words = slug.replace(/[-_.]+/g, ' ').trim() || slug;
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const withExtra = (extra: Extra) => (Object.keys(extra).length > 0 ? { extra } : {});

/** One import. Every method changes `project`, which starts as the project to change. */
class Importer {
  project: Project;
  readonly newId: NewId;
  constructor(project: Project, newId: NewId) {
    this.project = project;
    this.newId = newId;
  }

  private add<L extends 'agents' | 'instructions' | 'skills' | 'mcpServers'>(
    list: L,
    item: Project[L][number],
  ) {
    this.project = { ...this.project, [list]: [...this.project[list], item] };
    return item.id;
  }

  private change<L extends At['list']>(at: At<L>, change: Parameters<typeof update<L>>[2]) {
    this.project = update(this.project, at, change);
  }

  /** The name of a file as it is, unless another item has it. */
  private slug(list: 'agents' | 'instructions' | 'skills', wanted: string, notes: string[]) {
    if (!agentSchema.shape.slug.safeParse(wanted).success) {
      throw new FileProblem('Its name cannot be used as a file name.');
    }
    const others: { slug: string }[] =
      list === 'skills' ? [...this.project.skills, ...this.project.flows] : this.project[list];
    const slug = unique(
      wanted,
      others.map((item) => item.slug),
      '-',
    );
    if (slug !== wanted)
      notes.push(`Another item is called "${wanted}", so this one is "${slug}".`);
    return slug;
  }

  /** Server IDs for the names in a list of tools. Unknown ones are already set up at work. */
  private servers(mcp: AgentFile['mcp']): Agent['mcp'] {
    return mcp.map(({ server, tools }) => {
      const known = this.project.mcpServers.find(({ name }) => name === server);
      const serverId =
        known?.id ??
        this.add('mcpServers', {
          id: this.newId(),
          name: server,
          connection: { type: 'existing' },
        });
      return { serverId, tools };
    });
  }

  /** Skill IDs for the names in an agent. One without a file already exists at work. */
  private skills(slugs: string[], about: string, notes: string[]): string[] {
    const ids = slugs.map((slug) => {
      const known = this.project.skills.find((skill) => same(skill.slug, slug));
      if (known) return known.id;
      if (!agentSchema.shape.slug.safeParse(slug).success) {
        notes.push(`The skill name "${slug}" cannot be used, so it was left out.`);
        return null;
      }
      const line = about.split('\n').find((row) => row.startsWith(`- \`${slug}\`: `));
      notes.push(`The skill "${slug}" has no file here, so it is marked as existing at work.`);
      return this.add('skills', {
        id: this.newId(),
        slug,
        title: titleFrom(slug),
        kind: 'skill',
        existing: true,
        description: line?.slice(slug.length + 6) ?? '',
        body: '',
      });
    });
    return [...new Set(ids.filter((id) => id !== null))];
  }

  /** The instructions in an agent's text. The same one in several agents becomes one item. */
  private attached(parts: Titled[], notes: string[]): string[] {
    return parts.map(({ title, body }) => {
      const alike = this.project.instructions.filter((item) => item.title === title);
      const known = alike.find(
        (item) => item.scope.type === 'attached' && clean(item.body) === body,
      );
      if (known) return known.id;
      if (alike.length > 0) {
        notes.push(`Its text for "${title}" differs from another one, so both were kept.`);
      }
      return this.addInstruction(title, body, { type: 'attached' });
    });
  }

  private addInstruction(
    title: string,
    body: string,
    scope: Instruction['scope'],
    slug = this.slug('instructions', slugify(title) || 'instruction', []),
    extra: Extra = {},
  ) {
    const id = this.newId();
    return this.add('instructions', { id, slug, title, body, scope, ...withExtra(extra) });
  }

  addAgent(file: AgentFile, slug: string, notes: string[]) {
    const parts = agentParts(file.body);
    const mcp = this.servers(file.mcp);
    const skillIds = this.skills(file.skills, parts.Skills ?? '', notes);
    const agent: Agent = {
      id: this.newId(),
      slug: this.slug('agents', slug, notes),
      name: file.name ?? slug,
      description: file.description,
      role: '',
      instructionIds: [],
      skillIds,
      tools: file.tools,
      mcp,
      ...(file.model && { model: file.model }),
      ...(file.otherTools.length > 0 && { otherTools: file.otherTools }),
      ...withExtra(file.extra),
    };
    const before = this.project;
    const text = (draft: Agent) => agentBody(this.project, draft, { type: 'none' }).text;
    const structured = this.structured(agent, parts, notes);
    // Splitting the text must not change a single letter of it. Otherwise all of it is the role.
    if (structured && text(structured) === file.body) this.add('agents', structured);
    else {
      this.project = before;
      this.add('agents', { ...agent, role: file.body.replace(/^# Role\n\n/, '') });
    }
    const added = this.project.agents.at(-1);
    if (file.body.includes(FOLLOW)) {
      notes.push(
        `This agent runs a workflow. Its steps were kept as text. To see them on the canvas, import ${PROJECT_FILE} too.`,
      );
    } else if (parts.Task && parts['When you finish'] && added) {
      notes.push(
        'Its task and its last steps come from a workflow and were kept as text. Remove them before you use the agent in a new workflow.',
      );
    }
  }

  private structured(agent: Agent, parts: Parts, notes: string[]): Agent | null {
    if (parts.lead || !parts.Role) return null;
    const instructions = parts.Instructions ? titledParts(parts.Instructions) : [];
    const prompts = parts.Prompts ? titledParts(parts.Prompts) : [];
    if (!instructions || !prompts) return null;
    const promptIds = prompts.map(({ title, body }) => {
      const known = this.project.skills.find(
        (skill) => skill.kind === 'prompt' && clean(skill.body) === withoutAsk(body),
      );
      // Its own file has no title, but the agent's text does.
      if (known) this.change({ list: 'skills', id: known.id }, { title });
      return known?.id;
    });
    if (promptIds.some((id) => !id)) return null;
    const output = outputOf(parts);
    return {
      ...agent,
      role: parts.Role,
      ...(parts.Boundaries && { boundaries: parts.Boundaries }),
      instructionIds: this.attached(instructions, notes),
      skillIds: [...(promptIds as string[]), ...agent.skillIds],
      ...(output && { outputFormat: output }),
    };
  }

  /** Brings the differences between the exported file and the edited one into an agent. */
  changeAgent(id: string, old: AgentFile, file: AgentFile, notes: string[]) {
    const at = { list: 'agents' as const, id };
    const agent = find(this.project, at);
    if (!agent) return;
    const change: { [K in keyof Agent]?: Agent[K] | undefined } = {};
    if (file.name !== old.name) change.name = file.name ?? agent.slug;
    if (file.description !== old.description) change.description = file.description;
    if (file.model !== old.model) change.model = file.model;
    if (!equal([file.tools, file.mcp, file.otherTools], [old.tools, old.mcp, old.otherTools])) {
      // The export adds this one by itself.
      const other = file.otherTools.filter(
        (name) => name !== HANDOFF_TOOL || agent.otherTools?.includes(name),
      );
      change.tools = file.tools;
      change.mcp = this.servers(file.mcp);
      change.otherTools = other.length > 0 ? other : undefined;
    }
    const now = agentParts(file.body);
    const was = agentParts(old.body);
    if (!equal(file.skills, old.skills)) {
      const prompts = agent.skillIds.filter((skillId) =>
        this.project.skills.some((skill) => skill.id === skillId && skill.kind === 'prompt'),
      );
      change.skillIds = [...prompts, ...this.skills(file.skills, now.Skills ?? '', notes)];
    }
    Object.assign(change, changedExtra(agent.extra, old.extra, file.extra));

    const roleOf = (parts: Parts) => clean([parts.lead, parts.Role].filter(Boolean).join('\n\n'));
    if (roleOf(now) !== roleOf(was)) change.role = roleOf(now);
    if (now.Boundaries !== was.Boundaries) change.boundaries = now.Boundaries || undefined;
    if (now.Instructions !== was.Instructions) {
      const wanted = now.Instructions ? titledParts(now.Instructions) : [];
      if (wanted) change.instructionIds = this.changeAttached(agent, wanted, notes);
    }
    const place = placeOf(planWorkflow(this.project), agent);
    if (!place) {
      if (outputOf(now) !== outputOf(was)) change.outputFormat = outputOf(now) || undefined;
    } else {
      if (now['Output format'] !== was['Output format']) {
        change.outputFormat = now['Output format'] || undefined;
      }
      // After the agent's own task come those of the steps without an agent.
      const taskOf = (parts: Parts) => clean((parts.Task ?? '').split('\n\n## Then: ')[0] ?? '');
      if (taskOf(now) !== taskOf(was)) {
        const step = place.step.node.id;
        const flow = this.project.flows.find(({ nodes }) => nodes.some((node) => node.id === step));
        this.project = inFlow(this.project, flow?.id ?? '', (project) =>
          update<'steps'>(project, { list: 'steps', id: step }, { task: taskOf(now) } as object),
        );
      }
    }
    this.change(at, change);
  }

  private changeAttached(agent: Agent, wanted: Titled[], notes: string[]): string[] {
    const mine = agent.instructionIds.flatMap(
      (id) => find(this.project, { list: 'instructions', id }) ?? [],
    );
    return wanted.flatMap(({ title, body }) => {
      const own = mine.find((item) => item.title === title);
      if (!own) return this.attached([{ title, body }], notes);
      if (clean(own.body) !== body) {
        this.change({ list: 'instructions', id: own.id }, { body });
        const others = this.project.agents.filter(
          (other) => other.id !== agent.id && other.instructionIds.includes(own.id),
        );
        if (others.length > 0) {
          notes.push(
            `"${title}" is shared, so it also changes for ${others.map(({ name }) => name).join(', ')}.`,
          );
        }
      }
      return own.id;
    });
  }

  addSkill(file: SkillFile, slug: string, notes: string[]) {
    this.add('skills', {
      id: this.newId(),
      slug: this.slug('skills', slug, notes),
      title: titleFrom(slug),
      kind: file.manual ? 'prompt' : 'skill',
      description: file.description,
      body: file.body,
      ...(file.argumentHint && { argumentHint: file.argumentHint }),
      ...withExtra(file.extra),
    });
    if (file.body.startsWith(FOLLOW)) {
      notes.push(
        `This is a workflow. Its steps were kept as text, as a command you can still run. To see them on the canvas, import ${PROJECT_FILE} too.`,
      );
    }
  }

  /** A workflow is written as a skill or an agent too, but its steps cannot be read back. */
  changeSkill(at: At, old: SkillFile, file: SkillFile) {
    const texts = {
      ...(file.description !== old.description && { description: file.description }),
      ...(file.argumentHint !== old.argumentHint && { argumentHint: file.argumentHint }),
    };
    if (at.list === 'flows') return this.change({ list: 'flows', id: at.id }, texts);
    const skill = find(this.project, { list: 'skills', id: at.id });
    if (!skill) return;
    const change: { [K in keyof Skill]?: Skill[K] | undefined } = {
      ...texts,
      ...changedExtra(skill.extra, old.extra, file.extra),
    };
    if (file.manual !== old.manual) change.kind = file.manual ? 'prompt' : 'skill';
    if (file.body !== old.body) change.body = file.body;
    this.change({ list: 'skills', id: at.id }, change);
  }

  addFileInstruction(text: string, slug: string, notes: string[]) {
    const file = readInstruction(text);
    notes.push(...file.notes);
    if (!file.applyTo) {
      notes.push(
        'It has no applyTo pattern. It is in the library, but is exported only after you give it a pattern or attach it to an agent.',
      );
    }
    this.addInstruction(
      titleFrom(slug),
      file.body,
      file.applyTo ? { type: 'files', applyTo: file.applyTo } : { type: 'attached' },
      this.slug('instructions', slug, notes),
      file.extra,
    );
  }

  changeFileInstruction(id: string, before: string, after: string, notes: string[]) {
    const [old, file] = [readInstruction(before), readInstruction(after)];
    notes.push(...file.notes);
    const at = { list: 'instructions' as const, id };
    this.change(at, {
      ...(file.body !== old.body && { body: file.body }),
      ...(file.applyTo !== old.applyTo && {
        scope: { type: 'files' as const, applyTo: file.applyTo },
      }),
      ...changedExtra(find(this.project, at)?.extra, old.extra, file.extra),
    });
  }

  /** Instructions for the whole project. Returns whether anything is new. */
  mergeShared(parts: Titled[]) {
    let changed = false;
    for (const { title, body } of parts) {
      const known = this.project.instructions.find(
        (item) => item.scope.type === 'repository' && item.title === title,
      );
      if (known && clean(known.body) === body) continue;
      changed = true;
      if (known) this.change({ list: 'instructions', id: known.id }, { body });
      else this.addInstruction(title, body, { type: 'repository' });
    }
    return changed;
  }

  mergeServers(text: string, notes: string[]) {
    const { servers, problems } = readServers(text);
    notes.push(...problems);
    let changed = false;
    for (const { name, connection, extra, notes: own } of servers) {
      notes.push(...own);
      const known = this.project.mcpServers.find((server) => same(server.name, name));
      const next = { name, connection, ...withExtra(extra) };
      if (!known) this.add('mcpServers', { id: this.newId(), ...next });
      else if (known.connection.type === 'existing') continue;
      else if (equal({ id: known.id, ...next }, known)) continue;
      else this.change({ list: 'mcpServers', id: known.id }, { ...next, extra: next.extra });
      changed = true;
    }
    if (servers.length > 0 && changed) {
      this.project = { ...this.project, target: { ...this.project.target, includeMcpJson: true } };
    }
    return changed;
  }
}

/** Everything from the task on, when no workflow writes it. */
const outputOf = (parts: Parts) =>
  parts.Task || !parts['Output format']
    ? joinParts(parts, ['Task', 'Output format', 'When you finish'])
    : clean([parts['Output format'], joinParts(parts, ['When you finish'])].join('\n\n'));

/** Kept fields after an edit. Fields that the export itself had added are left alone. */
function changedExtra(
  own: Extra | undefined,
  old: Extra,
  file: Extra,
): { extra?: Extra | undefined } {
  if (equal(old, file)) return {};
  const extra: Extra = { ...own };
  for (const name of new Set([...Object.keys(old), ...Object.keys(file)])) {
    const value = file[name];
    if (equal(old[name], value)) continue;
    if (value === undefined) delete extra[name];
    else extra[name] = value;
  }
  return { extra: Object.keys(extra).length > 0 ? extra : undefined };
}

/** The blocks between our markers, and the text around them. */
function readMarked(text: string) {
  const blocks: { name: string; text: string }[] = [];
  const around = unix(text).replace(
    /<!-- agentloom:start ([a-z0-9-]+) -->\n([\s\S]*?)\n?<!-- agentloom:end \1 -->/g,
    (_, name: string, inside: string) => {
      blocks.push({ name, text: inside });
      return '';
    },
  );
  return { blocks, around: clean(around) };
}

const kinds: Record<Place['type'], string> = {
  agent: 'Agent',
  skill: 'Skill',
  prompt: 'Prompt',
  instruction: 'Instruction',
  repository: 'Project instructions',
  merge: 'Project instructions',
  mcp: 'MCP servers',
  project: 'Project file',
  guide: 'Run guide',
  'skill-file': 'Extra file of a skill',
};
/** Later ones refer to earlier ones. */
const order: Place['type'][] = [
  'project',
  'mcp',
  'skill',
  'prompt',
  'instruction',
  'repository',
  'merge',
  'agent',
  'guide',
  'skill-file',
];
const DELETE_OLD = (path: string, next: string) =>
  `It will be exported as ${next}. Delete ${path} at work then, so Copilot does not find both.`;

/** Whether some of the files are ones that this project writes. */
export function belongsTo(project: Project, files: OutputFile[]): boolean {
  const own = new Set(
    compile(project)
      .preview.map(({ path }) => path)
      .filter((path) => path !== paths.runGuide && path !== paths.mcp),
  );
  return [...locate(files.map(({ path }) => path)).values()].some(({ path }) => own.has(path));
}

/**
 * Turns files into a project, or brings them into one. A broken file is reported and never stops
 * the others. The given project is not changed.
 */
export function importFiles(files: OutputFile[], options: ImportOptions): ImportResult {
  const { newId, skip = new Set<string>() } = options;
  const places = locate(files.map(({ path }) => path));
  const found: Found[] = [];
  const work = files
    .flatMap((file) => {
      const place = places.get(file.path);
      return place ? [{ file, place }] : [];
    })
    .sort(
      (a, b) =>
        order.indexOf(a.place.type) - order.indexOf(b.place.type) ||
        (a.place.path < b.place.path ? -1 : 1),
    );

  let from: ImportResult['from'] = options.into ? 'open' : 'new';
  let base = options.into ?? null;
  const own = work.find(({ place }) => place.type === 'project');
  if (own) {
    const entry: Found = { path: own.file.path, status: 'new', kind: kinds.project, notes: [] };
    found.push(entry);
    const result = readProject(own.file.content);
    if (skip.has(own.file.path)) entry.skipped = true;
    else if (result.ok) {
      base = result.project;
      from = 'file';
    } else {
      entry.status = 'failed';
      entry.notes.push(result.errors[0] ?? '', 'The other files were read without it.');
    }
  }

  const fresh = !base;
  if (!base) {
    base = newProject(newId());
    // The marker holds the name of the project that wrote the file.
    const shared = work.find(({ place }) => place.type === 'repository' || place.type === 'merge');
    const marked = shared && readMarked(shared.file.content).blocks[0]?.name;
    const name = (marked && titleFrom(marked)) || clean(options.name ?? '') || 'Imported project';
    base = { ...base, name, flows: base.flows.map((flow) => ({ ...flow, name, slug: '-' })) };
  }

  const start = compile(base).preview;
  const written = new Map<string, LinkedFile>(start.map((file) => [file.path, file]));
  const importer = new Importer(base, newId);
  let hasShared = false;
  for (const { file, place } of work) {
    if (place.type === 'project') continue;
    const entry: Found = { path: file.path, status: 'new', kind: kinds[place.type], notes: [] };
    found.push(entry);
    const text = unix(file.content);
    const old = written.get(place.path);
    if (old && old.content === text) {
      entry.status = 'same';
      continue;
    }
    if (old && place.type !== 'guide') {
      entry.status = 'changed';
      entry.change = { before: old.content, after: text };
    }
    if (skip.has(file.path)) {
      entry.skipped = true;
      continue;
    }
    const before = importer.project;
    try {
      if (place.type === 'repository' || place.type === 'merge') {
        if (place.type === 'merge' && hasShared) {
          entry.status = 'left';
          entry.notes.push(`The same block is already in ${paths.repositoryInstructions}.`);
        } else hasShared = readShared(importer, entry, text, fresh, written.get(paths.merge));
      } else readOne(importer, entry, text, place, old);
    } catch (error) {
      importer.project = before;
      entry.status = 'failed';
      delete entry.change;
      entry.notes =
        error instanceof FileProblem ? [error.message] : ['This file cannot be understood.'];
    }
  }

  let { project } = importer;
  if (fresh) {
    const taken = project.skills.map((skill) => skill.slug);
    const slug = unique(slugify(project.name) || 'workflow', taken, '-');
    project = { ...project, flows: project.flows.map((flow) => ({ ...flow, slug })) };
  }
  // The same door as for every other document, so nothing invalid can get in.
  const checked = parseProject(project);
  if (!checked.ok) throw new Error(`These files cannot be imported. ${checked.errors[0] ?? ''}`);
  if (!fresh) compareResult(checked.project, work, found, start);
  const given = new Set(work.map(({ place }) => place.path));
  const missing =
    from === 'file' && work.length > 1
      ? start.map(({ path }) => path).filter((path) => !given.has(path) && !isDerived(path))
      : [];
  return { project: checked.project, from, found, missing };
}

const isDerived = (path: string) => path === paths.runGuide || path === paths.merge;

function readProject(text: string) {
  try {
    return parseProject(JSON.parse(unix(text)));
  } catch {
    return { ok: false as const, errors: ['The project file is not valid JSON.'] };
  }
}

/** Says what the next export would still write differently from the files. */
function compareResult(
  project: Project,
  work: { file: OutputFile; place: Place }[],
  found: Found[],
  start: LinkedFile[],
) {
  const next = new Map(compile(project).preview.map(({ path, content }) => [path, content]));
  for (const { file, place } of work) {
    const entry = found.find(({ path }) => path === file.path);
    const before = next.get(place.path);
    const after = unix(file.content);
    if (!entry || entry.skipped || before === undefined || before === after) continue;
    if (place.type === 'guide' || place.type === 'project') continue;
    if (entry.status === 'changed') entry.rest = { before, after };
    // A file nobody edited changes when it shares something with one that was.
    else if (entry.status === 'same' && start.some(({ path }) => path === place.path)) {
      entry.rest = { before, after };
    }
  }
}

function readOne(
  importer: Importer,
  entry: Found,
  text: string,
  place: Place,
  old: LinkedFile | undefined,
) {
  const { notes } = entry;
  const leave = (note: string) => {
    entry.status = 'left';
    notes.push(note);
  };
  switch (place.type) {
    case 'guide':
      return leave('It is written again with every export.');
    case 'skill-file':
      return leave('It stays in your project at work. AgentLoom does not change or export it.');
    case 'mcp':
      if (!importer.mergeServers(text, notes)) leave('Nothing new in it.');
      return;
    case 'agent': {
      const file = readAgent(text);
      notes.push(...file.notes);
      if (old?.owner?.list === 'agents') {
        return importer.changeAgent(old.owner.id, readAgent(old.content), file, notes);
      }
      if (old?.owner) {
        const asSkill = (from: AgentFile): SkillFile => ({
          ...from,
          argumentHint: undefined,
          manual: true,
        });
        return importer.changeSkill(old.owner, asSkill(readAgent(old.content)), asSkill(file));
      }
      importer.addAgent(file, place.slug, notes);
      const next = paths.agent(importer.project.agents.at(-1)?.slug ?? place.slug);
      if (next !== place.path) {
        entry.converted = /chatmode/i.test(place.path);
        notes.push(DELETE_OLD(place.path, next));
      }
      return;
    }
    case 'skill': {
      const file = readSkill(text, place.slug);
      notes.push(...file.notes);
      if (old?.owner) {
        return importer.changeSkill(old.owner, readSkill(old.content, place.slug), file);
      }
      if (importer.project.skills.some((skill) => skill.existing && same(skill.slug, place.slug))) {
        return leave('The project already refers to it as a skill that exists at work.');
      }
      return importer.addSkill(file, place.slug, notes);
    }
    case 'prompt': {
      const file = readPrompt(text);
      const slug = slugify(file.name ?? place.slug) || 'prompt';
      if (importer.project.skills.some((skill) => same(skill.slug, slug))) {
        return leave(`There is already a command /${slug}, so this older file was not converted.`);
      }
      entry.converted = true;
      notes.push(`Prompt files are no longer supported, so it is now the command /${slug}.`);
      importer.addSkill(file, slug, notes);
      const added = importer.project.skills.at(-1);
      notes.push(...file.notes, DELETE_OLD(place.path, paths.skill(added?.slug ?? slug)));
      return;
    }
    case 'instruction':
      if (old?.owner) {
        return importer.changeFileInstruction(old.owner.id, old.content, text, notes);
      }
      importer.addFileInstruction(text, place.slug, notes);
      {
        const added = importer.project.instructions.at(-1);
        const next = paths.instruction(added?.slug ?? place.slug);
        if (added?.scope.type === 'files' && next !== place.path) {
          notes.push(DELETE_OLD(place.path, next));
        }
      }
      return;
  }
}

/** Returns whether the file had our block. */
function readShared(
  importer: Importer,
  entry: Found,
  text: string,
  fresh: boolean,
  old: LinkedFile | undefined,
): boolean {
  const { blocks, around } = readMarked(text);
  const name = markerName(importer.project.name);
  const mine = blocks.filter((block) => fresh || block.name === name);
  let changed = false;
  for (const block of mine) {
    const parts = titledParts(block.text);
    if (!parts && !fresh) {
      throw new FileProblem('Between the markers, every text needs a ## heading above it.');
    }
    const whole = { title: 'Project instructions', body: clean(block.text) };
    changed = importer.mergeShared(parts ?? [whole].filter(({ body }) => body)) || changed;
  }
  const others = blocks.filter((block) => !mine.includes(block));
  if (others.length > 0) {
    entry.notes.push(
      `Left out: the part of another project (${others.map((block) => block.name).join(', ')}).`,
    );
  }
  if (around && fresh) {
    changed = importer.mergeShared([{ title: 'Copilot instructions', body: around }]) || changed;
    entry.notes.push(
      `The text outside ${startMarker('…')} and ${endMarker('…')} became one instruction. When you merge the next export, delete that text from your file, so it is not there twice.`,
    );
  } else if (around) entry.notes.push('The rest of the file is your own text and was left alone.');
  if (!changed) entry.status = mine.length > 0 ? 'same' : 'left';
  else if (old && mine[0] && !entry.change) {
    entry.status = 'changed';
    entry.change = { before: readMarked(old.content).blocks[0]?.text ?? '', after: mine[0].text };
  }
  return mine.length > 0;
}
