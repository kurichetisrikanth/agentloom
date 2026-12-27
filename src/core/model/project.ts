import { z } from 'zod';

/** One line of text, such as a name or title. */
const line = z.string().regex(/^[^\r\n]*$/, 'Must be a single line');
const id = z.string().min(1);

/**
 * Becomes a file or folder name, so it must not be able to leave its folder.
 * Naming rules of a target, such as "lowercase only", are checked by the validator.
 */
const slug = z
  .string()
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this rejects
  .regex(/^(?!\.)[^/\\:*?"<>|\u0000-\u001f]+(?<![. ])$/, 'Must be usable as a file name');

export const builtInToolSchema = z.enum([
  'read',
  'search',
  'edit',
  'execute',
  'agent',
  'web',
  'todo',
]);

/** Fields from an imported file that the app has no place for. They are written back on export. */
const extra = z.record(z.string(), z.json()).optional();
export type Extra = NonNullable<z.infer<typeof extra>>;

export const agentSchema = z.strictObject({
  id,
  slug,
  name: line.min(1),
  description: z.string(),
  role: z.string(),
  instructionIds: z.array(id),
  skillIds: z.array(id),
  tools: z.array(builtInToolSchema),
  mcp: z.array(
    z.strictObject({ serverId: id, tools: z.union([z.literal('*'), z.array(line.min(1))]) }),
  ),
  model: line.optional(),
  /** Names from an imported file that are neither built in nor from an MCP server. */
  otherTools: z.array(line.min(1)).optional(),
  /** What it must hand over. */
  outputFormat: z.string().optional(),
  /** What it must not do. */
  boundaries: z.string().optional(),
  extra,
});

export const instructionSchema = z.strictObject({
  id,
  slug,
  title: line.min(1),
  body: z.string(),
  scope: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('attached') }),
    z.strictObject({ type: z.literal('repository') }),
    z.strictObject({ type: z.literal('files'), applyTo: line }),
  ]),
  extra,
});

export const skillSchema = z.strictObject({
  id,
  slug,
  title: line.min(1),
  /** A prompt runs only when the user asks for it. */
  kind: z.enum(['skill', 'prompt']),
  /** Already set up at work, so it is referred to by its command name and no file is written. */
  existing: z.boolean().optional(),
  description: z.string(),
  body: z.string(),
  argumentHint: line.optional(),
  /** "You should get" in the run guide. */
  expect: line.optional(),
  extra,
});

export const mcpServerSchema = z.strictObject({
  id,
  name: line.regex(/^[^/\s]+$/, 'Must be one word without slashes'),
  /** `existing` means the server is already set up at work and is only referred to by name. */
  connection: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('existing') }),
    z.strictObject({
      type: z.literal('command'),
      command: line.min(1),
      args: z.array(z.string()),
      env: z.record(z.string(), z.string()),
    }),
    z.strictObject({ type: z.literal('http'), url: line.min(1) }),
  ]),
  extra,
});

const nodeBase = { id, groupId: id.optional() };
/** "You should get" in the run guide. */
const expect = line.optional();

export const flowNodeSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...nodeBase, type: z.literal('start') }),
  z.strictObject({ ...nodeBase, type: z.literal('end') }),
  z.strictObject({
    ...nodeBase,
    type: z.literal('agent'),
    agentId: id,
    title: line.optional(),
    task: z.string(),
    /** What the user sends to start this step. Defaults to the task. */
    sendMessage: line.optional(),
    expect,
    /** Extra text for the user when the workflow ends here. */
    closing: line.optional(),
  }),
  z.strictObject({
    ...nodeBase,
    type: z.literal('prompt'),
    title: line.min(1),
    text: z.string(),
    expect,
  }),
  z.strictObject({
    ...nodeBase,
    type: z.literal('skill'),
    skillId: id,
    task: z.string().optional(),
    expect,
  }),
  z.strictObject({
    ...nodeBase,
    type: z.literal('mcp'),
    serverId: id,
    tool: line.min(1),
    task: z.string(),
    expect,
  }),
  z.strictObject({ ...nodeBase, type: z.literal('decision'), question: line.min(1) }),
  z.strictObject({ ...nodeBase, type: z.literal('ask'), question: line.min(1) }),
  z.strictObject({
    ...nodeBase,
    type: z.literal('gate'),
    title: line.min(1),
    checklist: z.array(line.min(1)),
    strength: z.enum(['ask', 'strict']),
  }),
  z.strictObject({ ...nodeBase, type: z.literal('subflow'), flowId: id }),
]);

export const flowEdgeSchema = z.strictObject({
  id,
  from: id,
  /** Left out while a branch does not lead anywhere yet. That blocks export. */
  to: id.optional(),
  kind: z.enum(['next', 'approved', 'rejected', 'branch']),
  label: line.optional(),
  /** Plain language, on decision branches. */
  condition: line.optional(),
  otherwise: z.boolean().optional(),
  /** Required on edges that loop back. */
  maxAttempts: z.int().min(1).max(20).optional(),
});

export const flowSchema = z.strictObject({
  id,
  slug,
  name: line.min(1),
  description: z.string(),
  argumentHint: line.optional(),
  /** Rules for the whole workflow, such as "Do not change any files." */
  intro: z.string().optional(),
  mode: z.enum(['command', 'guided', 'coordinated']),
  nodes: z.array(flowNodeSchema),
  edges: z.array(flowEdgeSchema),
  groups: z.array(z.strictObject({ id, title: line, collapsed: z.boolean() })),
});

export const CURRENT_VERSION = 1;
export const DEFAULT_AGENT_SIZE = 10_000;
/** The most text an agent can have. Documented by GitHub. */
export const MAX_AGENT_TEXT = 30_000;

const projectShape = z.strictObject({
  schemaVersion: z.literal(CURRENT_VERSION),
  id,
  name: line.min(1),
  target: z.strictObject({
    profile: z.literal('copilot-harness'),
    /** `tool` uses experimental handoff buttons. */
    handoff: z.enum(['manual', 'tool']),
    allowedModels: z.array(line.min(1)),
    includeMcpJson: z.boolean(),
    /** Characters in an agent file before a warning. Our own guideline, 10,000 when left out. */
    agentSizeLimit: z.int().min(1000).max(MAX_AGENT_TEXT).optional(),
  }),
  agents: z.array(agentSchema),
  instructions: z.array(instructionSchema),
  skills: z.array(skillSchema),
  mcpServers: z.array(mcpServerSchema),
  /** The first is the main workflow. The rest are sub-flows. */
  flows: z.array(flowSchema),
  view: z.strictObject({
    positions: z.record(z.string(), z.strictObject({ x: z.number(), y: z.number() })),
  }),
});

export type Project = z.infer<typeof projectShape>;
export type Agent = z.infer<typeof agentSchema>;
export type Instruction = z.infer<typeof instructionSchema>;
export type Skill = z.infer<typeof skillSchema>;
export type McpServer = z.infer<typeof mcpServerSchema>;
export type Flow = z.infer<typeof flowSchema>;
export type FlowNode = z.infer<typeof flowNodeSchema>;
export type FlowEdge = z.infer<typeof flowEdgeSchema>;
export type BuiltInTool = z.infer<typeof builtInToolSchema>;

/** Every ID is unique, and everything a document refers to exists. */
export const projectSchema = projectShape.superRefine((project, ctx) => {
  const report = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path, message });
  const collect = (path: string[], list: { id: string }[]) => {
    const ids = new Set<string>();
    list.forEach((item, i) => {
      if (ids.has(item.id)) report([...path, i, 'id'], `Duplicate ID "${item.id}"`);
      ids.add(item.id);
    });
    return ids;
  };
  const agents = collect(['agents'], project.agents);
  const instructions = collect(['instructions'], project.instructions);
  const skills = collect(['skills'], project.skills);
  const servers = collect(['mcpServers'], project.mcpServers);
  const flows = collect(['flows'], project.flows);
  const steps = new Set<string>();
  const need = (known: Set<string>, ref: string, path: (string | number)[], what: string) => {
    if (!known.has(ref)) report(path, `Refers to ${what} "${ref}", which does not exist`);
  };

  project.agents.forEach((agent, a) => {
    agent.instructionIds.forEach((ref, i) => {
      need(instructions, ref, ['agents', a, 'instructionIds', i], 'instruction');
    });
    agent.skillIds.forEach((ref, i) => {
      need(skills, ref, ['agents', a, 'skillIds', i], 'skill');
    });
    agent.mcp.forEach((entry, i) => {
      need(servers, entry.serverId, ['agents', a, 'mcp', i], 'MCP server');
    });
  });
  project.flows.forEach((flow, f) => {
    const nodes = collect(['flows', String(f), 'nodes'], flow.nodes);
    const groups = collect(['flows', String(f), 'groups'], flow.groups);
    collect(['flows', String(f), 'edges'], flow.edges);
    // Positions are kept by step ID, so a step ID cannot be used in two workflows.
    for (const node of nodes) {
      if (steps.has(node)) report(['flows', f, 'nodes'], `Duplicate ID "${node}"`);
      steps.add(node);
    }
    flow.nodes.forEach((node, n) => {
      const path = ['flows', f, 'nodes', n];
      if (node.groupId) need(groups, node.groupId, path, 'group');
      if (node.type === 'agent') need(agents, node.agentId, path, 'agent');
      if (node.type === 'skill') need(skills, node.skillId, path, 'skill');
      if (node.type === 'mcp') need(servers, node.serverId, path, 'MCP server');
      if (node.type === 'subflow') need(flows, node.flowId, path, 'sub-flow');
    });
    flow.edges.forEach((edge, e) => {
      need(nodes, edge.from, ['flows', f, 'edges', e, 'from'], 'step');
      if (edge.to !== undefined) need(nodes, edge.to, ['flows', f, 'edges', e, 'to'], 'step');
    });
  });
});
