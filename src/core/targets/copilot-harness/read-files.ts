import { clean, oneLine } from '../../compile/markdown.ts';
import {
  type BuiltInTool,
  builtInToolSchema,
  type Extra,
  type McpServer,
  mcpServerSchema,
} from '../../model/project.ts';
import { containsSecret, looksLikeSecret } from '../../validate/secrets.ts';
import { FileProblem, parseFrontmatter } from './read-markdown.ts';
import { askForVariables } from './steps.ts';

/** What each kind of file says, before it becomes part of a project. `notes` are for the user. */
type Read = { extra: Extra; notes: string[] };
export type AgentFile = Read & {
  /** Missing when the file has no name of its own. */
  name: string | undefined;
  description: string;
  tools: BuiltInTool[];
  mcp: { server: string; tools: '*' | string[] }[];
  otherTools: string[];
  model: string | undefined;
  skills: string[];
  body: string;
};
export type SkillFile = Read & {
  description: string;
  argumentHint: string | undefined;
  manual: boolean;
  body: string;
};
export type InstructionFile = Read & { applyTo: string; body: string };

const show = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));
const textOf = (value: unknown) =>
  ['string', 'number', 'boolean'].includes(typeof value) ? String(value).trim() : '';
const lineOf = (value: unknown) => oneLine(textOf(value)) || undefined;
const listOf = (value: unknown) =>
  (Array.isArray(value) ? value : textOf(value).split(','))
    .map((item) => oneLine(textOf(item)))
    .filter(Boolean);

/** Takes the fields we know out of a file. What is left is kept as it is. */
function take<K extends string>(fields: Extra, names: readonly K[], notes: string[]) {
  const known: Partial<Record<K, unknown>> = {};
  const extra: Extra = {};
  for (const [name, value] of Object.entries(fields)) {
    if ((names as readonly string[]).includes(name)) known[name as K] = value;
    else if (containsSecret({ [name]: value })) {
      notes.push(`The field "${name}" was left out, because it looks like it holds a secret.`);
    } else extra[name] = value;
  }
  return { known, extra };
}

/** Documented names for the same tools. They are compared without case. */
const aliases: Record<string, BuiltInTool> = {
  shell: 'execute',
  bash: 'execute',
  powershell: 'execute',
  notebookread: 'read',
  multiedit: 'edit',
  write: 'edit',
  notebookedit: 'edit',
  grep: 'search',
  glob: 'search',
  'custom-agent': 'agent',
  task: 'agent',
  websearch: 'web',
  webfetch: 'web',
  todowrite: 'todo',
};
const builtIn = (name: string): BuiltInTool | undefined => {
  const lower = name.toLowerCase();
  const result = builtInToolSchema.safeParse(lower);
  if (result.success) return result.data;
  return Object.hasOwn(aliases, lower) ? aliases[lower] : undefined;
};

function readTools(value: unknown) {
  const tools = new Set<BuiltInTool>();
  const other = new Set<string>();
  const servers = new Map<string, Set<string>>();
  // Without a list, an agent can use everything.
  for (const name of value === undefined || value === null ? ['*'] : listOf(value)) {
    const known = builtIn(name);
    const [, server = '', tool = ''] = /^([^/\s]+)\/(.+)$/.exec(name) ?? [];
    if (known) tools.add(known);
    // `search/codebase` is a part of a built-in tool. Allowing all of it could be too much.
    else if (!server || server === 'vscode' || builtIn(server)) other.add(name);
    else servers.set(server, (servers.get(server) ?? new Set()).add(tool));
  }
  return {
    tools: builtInToolSchema.options.filter((tool) => tools.has(tool)),
    otherTools: [...other],
    mcp: [...servers].map(([server, names]) => ({
      server,
      tools: names.has('*') ? ('*' as const) : [...names],
    })),
  };
}

const OLD_SYNTAX = /#(?:tool|file):/;
const oldSyntax = (body: string) =>
  OLD_SYNTAX.test(body)
    ? ['The text uses #tool: or #file:, which the Copilot harness does not support.']
    : [];

const agentFields = [
  'name',
  'description',
  'tools',
  'model',
  'skills',
  'infer',
  'agents',
  'handoffs',
  'argument-hint',
  'model-policy',
] as const;

export function readAgent(text: string): AgentFile {
  const { fields, body } = parseFrontmatter(text);
  const notes: string[] = [];
  const { known, extra } = take(fields, agentFields, notes);
  const dropped = (['agents', 'handoffs', 'argument-hint', 'model-policy'] as const).filter(
    (name) => known[name] !== undefined,
  );
  if (dropped.length > 0) {
    notes.push(
      `Left out, because the Copilot harness does not support them: ${dropped.map((name) => `${name} (${show(known[name])})`).join('; ')}.`,
    );
  }
  if (known.infer === false && extra['disable-model-invocation'] === undefined) {
    extra['disable-model-invocation'] = true;
    notes.push('The old field "infer: false" became "disable-model-invocation: true".');
  }
  const { tools, mcp, otherTools } = readTools(known.tools);
  if (known.tools === undefined || known.tools === null) {
    notes.push('It has no list of tools, so it can use everything. Choose its tools.');
  }
  const unknown = otherTools.filter((name) => name !== '*');
  if (unknown.length > 0) {
    notes.push(`Kept, but not known to AgentLoom: the tools ${unknown.join(', ')}.`);
  }
  // A list of models has no place in the app, so it is kept as it is.
  const isList = Array.isArray(known.model);
  if (isList) extra.model = known.model as Extra[string];
  return {
    name: lineOf(known.name),
    description: textOf(known.description),
    tools,
    mcp,
    otherTools,
    model: isList ? undefined : lineOf(known.model),
    skills: listOf(known.skills ?? []),
    extra,
    body: clean(body),
    notes: [...notes, ...oldSyntax(body)],
  };
}

/** `[version]` without quotes is a list in YAML, but it is meant as text. */
const hintOf = (value: unknown) =>
  Array.isArray(value) ? `[${listOf(value).join(', ')}]` : lineOf(value);

const skillFields = ['name', 'description', 'argument-hint', 'disable-model-invocation'] as const;

export function readSkill(text: string, slug: string): SkillFile {
  const { fields, body } = parseFrontmatter(text);
  const notes: string[] = [];
  const { known, extra } = take(fields, skillFields, notes);
  const name = lineOf(known.name);
  if (name !== slug) {
    notes.push(
      `Its name is ${name ? `"${name}"` : 'missing'}, but Copilot needs the name of its folder. "${slug}" is used.`,
    );
  }
  return {
    description: textOf(known.description),
    argumentHint: hintOf(known['argument-hint']),
    manual: known['disable-model-invocation'] === true,
    extra,
    body: withoutAsk(body),
    notes,
  };
}

/** The export adds a sentence that asks for variables, so it must not be added twice. */
export function withoutAsk(text: string) {
  const [first = '', ...rest] = clean(text).split('\n\n');
  const body = clean(rest.join('\n\n'));
  return first && first === askForVariables(body) ? body : clean(text);
}

const promptFields = [
  'name',
  'description',
  'argument-hint',
  'agent',
  'mode',
  'model',
  'tools',
] as const;

/** An old prompt file, as the skill it can be turned into. */
export function readPrompt(text: string): SkillFile & { name: string | undefined } {
  const { fields, body } = parseFrontmatter(text);
  const notes: string[] = [];
  const { known, extra } = take(fields, promptFields, notes);
  const lost = (['agent', 'mode', 'model', 'tools'] as const).filter(
    (name) => known[name] !== undefined,
  );
  if (lost.length > 0) {
    notes.push(
      `A command cannot choose these, so they were lost: ${lost.map((name) => `${name} (${show(known[name])})`).join('; ')}.`,
    );
  }
  const converted = body.replace(/\$\{input:([^}:]+)(?::[^}]*)?\}/g, (_, name: string) => {
    const word = name.trim();
    // Capitals would mean something to fill in at work.
    return `{{${/^[A-Z][A-Z0-9_]*$/.test(word) ? word.toLowerCase() : word}}}`;
  });
  if (converted !== body) notes.push(`\${input:name} was written as {{name}}.`);
  const others = new Set(
    converted.match(/\$\{(?:selection|selectedText|file\w*|workspaceFolder\w*)\}/g) ?? [],
  );
  if (others.size > 0) {
    notes.push(`Copilot does not fill in ${[...others].join(', ')} in a skill. Rewrite that part.`);
  }
  return {
    name: lineOf(known.name),
    description: textOf(known.description),
    argumentHint: hintOf(known['argument-hint']),
    manual: true,
    extra,
    body: clean(converted),
    notes: [...notes, ...oldSyntax(body)],
  };
}

export function readInstruction(text: string): InstructionFile {
  const { fields, body } = parseFrontmatter(text);
  const notes: string[] = [];
  const { known, extra } = take(fields, ['applyTo'] as const, notes);
  // Not split at commas, because a pattern such as `*.{ts,tsx}` has its own.
  const patterns = Array.isArray(known.applyTo) ? listOf(known.applyTo).join(',') : known.applyTo;
  return { applyTo: lineOf(patterns) ?? '', extra, body: clean(body), notes };
}

export type ServerFile = {
  name: string;
  connection: McpServer['connection'];
  extra: Extra;
  notes: string[];
};

const isRecord = (value: unknown): value is Extra =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const SECRET_NAME =
  /password|passwd|secret|token|api[_-]?key|access[_-]?key|credential|authorization/i;

/** Replaces values that must never be stored by a reference with the same name. */
function withoutSecrets(values: unknown, notes: string[]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(isRecord(values) ? values : {}).map(([key, value]) => {
      const text = textOf(value);
      const isLiteral = text !== '' && !text.includes('${') && !/^\d+$/.test(text);
      const isSecret =
        looksLikeSecret(`${key}: ${text}`) ||
        looksLikeSecret(text) ||
        (isLiteral && SECRET_NAME.test(key));
      if (!isSecret) return [key, text];
      const name = key.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      notes.push(
        `The value of ${key} looks like a secret, so it was replaced by \${${name}}. Set it at work.`,
      );
      return [key, `\${${name}}`];
    }),
  );
}

function readServer(name: string, entry: unknown): ServerFile {
  const problem = (text: string) => new FileProblem(`Server "${name}": ${text}`);
  if (!mcpServerSchema.shape.name.safeParse(name).success) {
    throw problem('the name must be one word without spaces or slashes.');
  }
  if (!isRecord(entry)) throw problem('its settings are missing.');
  const { type, command, args, env, url, tools, ...rest } = entry;
  const notes: string[] = [];
  const extra: Extra = { ...rest };
  if (tools !== undefined && JSON.stringify(tools) !== '["*"]') extra.tools = tools;
  if (extra.headers !== undefined) extra.headers = withoutSecrets(extra.headers, notes);
  let connection: McpServer['connection'];
  if (typeof url === 'string' && lineOf(url)) {
    connection = { type: 'http', url: oneLine(url) };
    if (type === 'sse') {
      extra.type = type;
      notes.push(`"${name}" uses the old connection type sse. Use http if the server has it.`);
    }
  } else if (typeof command === 'string' && lineOf(command)) {
    connection = {
      type: 'command',
      command: oneLine(command),
      args: (Array.isArray(args) ? args : []).map(textOf),
      env: withoutSecrets(env, notes),
    };
  } else throw problem('it needs a command or a url.');
  if (containsSecret({ connection, extra })) {
    notes.push(
      `"${name}" seems to hold a secret, so only its name was kept. Write \${NAME} there and import it again.`,
    );
    return { name, connection: { type: 'existing' }, extra: {}, notes };
  }
  return { name, connection, extra, notes };
}

/** The servers of `.mcp.json`. One that is wrong does not stop the others. */
export function readServers(text: string): { servers: ServerFile[]; problems: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new FileProblem(
      'This is not valid JSON. Comments and a comma after the last item are not allowed.',
    );
  }
  if (!isRecord(value) || !isRecord(value.mcpServers)) {
    throw new FileProblem(
      isRecord(value) && 'servers' in value
        ? 'This is the older format of VS Code, with "servers". Copilot needs "mcpServers".'
        : 'It has no "mcpServers".',
    );
  }
  const problems: string[] = [];
  const servers = Object.entries(value.mcpServers).flatMap(([name, entry]) => {
    try {
      return [readServer(name, entry)];
    } catch (error) {
      if (!(error instanceof FileProblem)) throw error;
      problems.push(error.message);
      return [];
    }
  });
  return { servers, problems };
}
