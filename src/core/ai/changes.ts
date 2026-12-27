import { z } from 'zod';
import { oneLine } from '../compile/markdown.ts';
import { builtInToolSchema } from '../model/project.ts';

/**
 * What an AI chat may ask for. There are five operations: add, update, remove, attach and connect.
 * An answer never contains a whole project, and nothing here can touch the project settings.
 */

/** Put where the app left something out of a message. A text that contains one is never accepted. */
export const SHORTENED = '[shortened by the app';
/** Only in the example of a message, to tell a pasted message from an answer. */
export const EXAMPLE = 'ID of the step before it';
export const LEFT_OUT = '[line left out by the app]';

const text = z
  .string()
  .max(30_000)
  .refine((value) => !value.includes(SHORTENED) && !value.includes(LEFT_OUT), {
    message: 'repeats a text that the app had shortened, so the rest of it would be lost',
  });
const line = text.transform(oneLine);
const name = line.pipe(z.string().min(1, 'must not be empty').max(200));
const ref = z.string().trim().min(1, 'must not be empty').max(200);
const attempts = z.int().min(1).max(20).optional();
const scope = z.enum(['agents', 'project', 'files']);
const strength = z.enum(['ask', 'strict']);
const refs = z.array(ref).default([]);

const branch = z.object({
  name,
  condition: line.optional(),
  otherwise: z.boolean().optional(),
  to: ref.optional(),
  attempts,
});
const step = {
  do: z.literal('add'),
  type: z.literal('step'),
  id: ref,
  /** The step it is placed behind. It takes over the line that starts there. */
  after: ref.optional(),
  /** Which way out of that step, when it has several. */
  branch: ref.optional(),
};
const next = ref.optional();
const expect = line.optional();
const add = { do: z.literal('add'), id: ref, name };
const update = { do: z.literal('update'), id: ref };
const remove = { do: z.literal('remove') };
const attach = { do: z.literal('attach'), agent: ref, id: ref };

const some = <T extends z.ZodRawShape>(shape: T) =>
  z.object(shape).refine((value) => Object.values(value).some((entry) => entry !== undefined), {
    message: 'has no field that can be changed',
  });

export const schemas = {
  'add agent': z.object({
    ...add,
    type: z.literal('agent'),
    description: text,
    role: text,
    boundaries: text.optional(),
    outputFormat: text.optional(),
    tools: z.array(builtInToolSchema).default(['read', 'search']),
    instructions: refs,
    skills: refs,
  }),
  'add instruction': z.object({
    ...add,
    type: z.literal('instruction'),
    text,
    scope: scope.default('agents'),
    files: line.optional(),
  }),
  'add skill': z.object({ ...add, type: z.literal('skill'), description: text, text }),
  'add command': z.object({ ...add, type: z.literal('command'), description: text, text }),
  'add server': z.object({ ...add, type: z.literal('server') }),
  'add step agent': z.object({
    ...step,
    kind: z.literal('agent'),
    agent: ref,
    task: text,
    name: line.optional(),
    expect,
    next,
  }),
  'add step prompt': z.object({ ...step, kind: z.literal('prompt'), name, text, expect, next }),
  'add step skill': z.object({
    ...step,
    kind: z.literal('skill'),
    skill: ref,
    task: text.optional(),
    expect,
    next,
  }),
  'add step mcp': z.object({
    ...step,
    kind: z.literal('mcp'),
    server: ref,
    tool: name,
    task: text,
    expect,
    next,
  }),
  'add step decision': z.object({
    ...step,
    kind: z.literal('decision'),
    question: name,
    branches: z.array(branch).min(2).max(10),
  }),
  'add step ask': z.object({
    ...step,
    kind: z.literal('ask'),
    question: name,
    branches: z.array(branch).min(2).max(4),
  }),
  'add step gate': z.object({
    ...step,
    kind: z.literal('gate'),
    name,
    checklist: z.array(name).default([]),
    strength: strength.default('ask'),
    approved: next,
    rejected: next,
  }),
  'update agent': z.object({
    ...update,
    type: z.literal('agent'),
    set: some({
      name: name.optional(),
      description: text.optional(),
      role: text.optional(),
      boundaries: text.optional(),
      outputFormat: text.optional(),
      tools: z.array(builtInToolSchema).optional(),
    }),
  }),
  'update instruction': z.object({
    ...update,
    type: z.literal('instruction'),
    set: some({
      name: name.optional(),
      text: text.optional(),
      scope: scope.optional(),
      files: line.optional(),
    }),
  }),
  'update skill': z.object({
    ...update,
    type: z.literal('skill'),
    set: some({
      name: name.optional(),
      description: text.optional(),
      text: text.optional(),
    }),
  }),
  'update step': z.object({
    ...update,
    type: z.literal('step'),
    set: some({
      name: line.optional(),
      agent: ref.optional(),
      task: text.optional(),
      text: text.optional(),
      question: name.optional(),
      tool: name.optional(),
      checklist: z.array(name).optional(),
      strength: strength.optional(),
      expect,
    }),
  }),
  'update workflow': z.object({
    do: z.literal('update'),
    type: z.literal('workflow'),
    set: some({
      name: name.optional(),
      description: text.optional(),
      intro: text.optional(),
      mode: z.enum(['command', 'guided', 'coordinated']).optional(),
      argumentHint: line.optional(),
    }),
  }),
  'remove agent': z.object({ ...remove, type: z.literal('agent'), id: ref }),
  'remove step': z.object({ ...remove, type: z.literal('step'), id: ref }),
  'remove branch': z.object({ ...remove, type: z.literal('branch'), id: ref, branch: ref }),
  'remove instruction': z.object({
    ...remove,
    type: z.literal('instruction'),
    id: ref,
    from: ref.optional(),
  }),
  'remove skill': z.object({
    ...remove,
    type: z.literal('skill'),
    id: ref,
    from: ref.optional(),
  }),
  'remove server': z.object({
    ...remove,
    type: z.literal('server'),
    id: ref,
    from: ref.optional(),
  }),
  'attach instruction': z.object({ ...attach, type: z.literal('instruction') }),
  'attach skill': z.object({ ...attach, type: z.literal('skill') }),
  'attach server': z.object({
    ...attach,
    type: z.literal('server'),
    tools: z.array(name).min(1).optional(),
  }),
  'attach tool': z.object({ ...attach, type: z.literal('tool'), id: builtInToolSchema }),
  connect: z.object({
    do: z.literal('connect'),
    from: ref,
    branch: ref.optional(),
    to: ref,
    condition: line.optional(),
    otherwise: z.boolean().optional(),
    attempts,
  }),
};

type Schemas = typeof schemas;
export type ChangeOf<K extends keyof Schemas> = z.infer<Schemas[K]>;
export type Change = { [K in keyof Schemas]: ChangeOf<K> }[keyof Schemas];
/** A change with its place in the answer, counted from 1, so messages can name it. */
export type NumberedChange = { number: number; change: Change };
export type StepChange = Extract<Change, { do: 'add'; type: 'step' }>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Many models write null for a field they leave out. */
function withoutNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== null)
      .map(([key, entry]) => [key, withoutNulls(entry)]),
  );
}

const quoted = (value: unknown) =>
  typeof value === 'string' ? `"${value.slice(0, 60)}"` : 'something else';

export type ParsedChange =
  { ok: true; change: Change; ignored: string[] } | { ok: false; problem: string };

/** Checks one change on its own, so one mistake does not spoil the rest of the answer. */
export function parseChange(input: unknown): ParsedChange {
  const no = (problem: string) => ({ ok: false as const, problem });
  const value = withoutNulls(input);
  if (!isObject(value)) return no('is not an object');
  const { do: verb, type, kind } = value;
  const verbs = ['add', 'update', 'remove', 'attach', 'connect'];
  if (typeof verb !== 'string' || !verbs.includes(verb)) {
    return no(`"do" is ${quoted(verb)}, but must be one of ${verbs.join(', ')}`);
  }
  const key =
    verb === 'connect'
      ? 'connect'
      : [verb, type, ...(verb === 'add' && type === 'step' ? [kind] : [])].join(' ');
  if (!Object.hasOwn(schemas, key)) {
    const field = verb === 'add' && type === 'step' ? 'kind' : 'type';
    return no(`"${field}" is ${quoted(value[field])}, which cannot be used with "${verb}"`);
  }
  const schema = schemas[key as keyof Schemas];
  const result = schema.safeParse(value);
  if (!result.success) {
    const problems = result.error.issues.map(({ path, message }) =>
      path.length > 0 ? `"${path.join('.')}": ${message}` : message,
    );
    return no([...new Set(problems)].slice(0, 4).join('; '));
  }
  const ignored = Object.keys(value).filter((field) => !(field in schema.shape));
  if (isObject(value.set) && 'set' in result.data) {
    const known = result.data.set as object;
    ignored.push(...Object.keys(value.set).filter((field) => !(field in known)));
  }
  return { ok: true, change: result.data, ignored };
}
