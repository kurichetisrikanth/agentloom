import type { At } from '../edit/fields.ts';
import { cardId, mainFlow } from '../edit/flow.ts';
import { groupCardId } from '../edit/groups.ts';
import { itemOf } from '../edit/items.ts';
import { exitName, exitsOf } from '../model/graph.ts';
import type { Flow, FlowNode, Project } from '../model/project.ts';
import { EXAMPLE, SHORTENED } from './changes.ts';
import { type Sensitive, sensitiveIn, withoutSensitive } from './sensitive.ts';

/** The most text in one message. Our own limit, small enough for the chats we know of. */
export const MAX_MESSAGE = 30_000;

export type Request =
  | { kind: 'own'; text: string }
  | { kind: 'create'; text: string }
  | { kind: 'improve'; at: At; text: string }
  | { kind: 'gaps'; text: string };

export type Message = {
  text: string;
  /** Texts with something in them that should perhaps not leave the organization. */
  flagged: { where: string; what: Sensitive[] }[];
  /** Whether some texts had to be shortened to fit. */
  isShortened: boolean;
  isTooLong: boolean;
};

/** What is sent in full. Everything else is only named, so the AI knows what is there. */
type Scope = { has: (list: At['list'], id: string) => boolean };
const everything: Scope = { has: () => true };

/** The selected steps and cards, with everything they use. */
export function scopeOfSelection(project: Project, canvasIds: string[]): Scope {
  const flow = mainFlow(project);
  const chosen = new Set(canvasIds);
  const full = new Set<string>();
  const add = (list: At['list'], id: string) => full.add(`${list} ${id}`);
  const steps = flow.nodes.filter(
    (node) => chosen.has(node.id) || (node.groupId && chosen.has(groupCardId(node.groupId))),
  );
  for (const node of steps) {
    add('steps', node.id);
    const item = itemOf(node);
    if (item) for (const list of ['agents', 'skills', 'mcpServers'] as const) add(list, item);
    const agent = node.type === 'agent' && project.agents.find((entry) => entry.id === item);
    if (!agent) continue;
    for (const id of agent.instructionIds) add('instructions', id);
    for (const id of agent.skillIds) add('skills', id);
  }
  for (const { id } of project.instructions) if (chosen.has(cardId(id))) add('instructions', id);
  return { has: (list, id) => full.has(`${list} ${id}`) };
}

const scopeOfItem = (at: At): Scope => ({ has: (list, id) => list === at.list && id === at.id });

type Values = Record<string, unknown>;
/** Leaves out what is empty, so that the message stays short. */
const filled = (values: Values): Values =>
  Object.fromEntries(
    Object.entries(values).filter(
      ([, value]) =>
        value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0),
    ),
  );

function waysOut(flow: Flow, node: FlowNode): Values {
  const exits = exitsOf(flow, node.id);
  if (node.type === 'gate') {
    const to = (kind: string) => exits.find((edge) => edge.kind === kind);
    return {
      approved: to('approved')?.to,
      rejected: to('rejected')?.to,
      attempts: to('rejected')?.maxAttempts,
    };
  }
  if (node.type === 'decision' || node.type === 'ask') {
    return {
      branches: exits.map((edge) =>
        filled({
          name: exitName(edge),
          condition: edge.condition,
          otherwise: edge.otherwise,
          to: edge.to,
          attempts: edge.maxAttempts,
        }),
      ),
    };
  }
  return { next: exits[0]?.to };
}

function stepValues(project: Project, flow: Flow, node: FlowNode, scope: Scope): Values {
  const out = waysOut(flow, node);
  const base = { id: node.id, kind: node.type };
  const isFull = scope.has('steps', node.id);
  const only = (values: Values) => (isFull ? values : {});
  switch (node.type) {
    case 'agent': {
      const { agentId, title, task, expect } = node;
      return { ...base, agent: agentId, ...only({ name: title, task, expect }), ...out };
    }
    case 'prompt':
      return {
        ...base,
        name: node.title,
        ...only({ text: node.text, expect: node.expect }),
        ...out,
      };
    case 'skill':
      return {
        ...base,
        skill: node.skillId,
        ...only({ task: node.task, expect: node.expect }),
        ...out,
      };
    case 'mcp': {
      const { serverId, tool, task, expect } = node;
      return { ...base, server: serverId, tool, ...only({ task, expect }), ...out };
    }
    case 'gate':
      return {
        ...base,
        name: node.title,
        strength: node.strength,
        ...only({ checklist: node.checklist }),
        ...out,
      };
    case 'decision':
    case 'ask':
      return { ...base, question: node.question, ...out };
    case 'subflow':
      return {
        ...base,
        name: project.flows.find((item) => item.id === node.flowId)?.name,
        ...out,
      };
    default:
      return { ...base, ...out };
  }
}

type Section = { heading: string; entries: { where: string; values: Values }[] };

function sectionsOf(project: Project, scope: Scope): Section[] {
  const flow = mainFlow(project);
  const { name, description, intro, mode, argumentHint } = flow;
  return [
    {
      heading: 'workflow',
      entries: [
        {
          where: `Workflow "${name}"`,
          values: { name, description, mode, intro, argumentHint },
        },
      ],
    },
    {
      heading: 'steps',
      entries: flow.nodes.map((node) => ({
        where: `A step of kind ${node.type}`,
        values: stepValues(project, flow, node, scope),
      })),
    },
    {
      heading: 'agents',
      entries: project.agents.map((agent) => {
        const { id, name, description, role, boundaries, outputFormat, tools, mcp } = agent;
        const { instructionIds: instructions, skillIds: skills } = agent;
        const servers = mcp.map((entry) => entry.serverId);
        const texts = { description, role, boundaries, outputFormat };
        const links = { tools, instructions, skills, servers };
        return {
          where: `Agent "${name}"`,
          values: { id, name, ...(scope.has('agents', id) && texts), ...links },
        };
      }),
    },
    {
      heading: 'instructions',
      entries: project.instructions.map(({ id, title, body, scope: applies }) => ({
        where: `Instruction "${title}"`,
        values: {
          id,
          name: title,
          scope: { attached: 'agents', repository: 'project', files: 'files' }[applies.type],
          files: applies.type === 'files' ? applies.applyTo : undefined,
          ...(scope.has('instructions', id) && { text: body }),
        },
      })),
    },
    {
      heading: 'skills',
      entries: project.skills.map(({ id, title, kind, description, body }) => ({
        where: `"${title}"`,
        values: {
          id,
          name: title,
          type: kind === 'prompt' ? 'command' : 'skill',
          ...(scope.has('skills', id) && { description, text: body }),
        },
      })),
    },
    {
      // Never how a server is reached: that is internal, and no change needs it.
      heading: 'servers',
      entries: project.mcpServers.map(({ id, name }) => ({
        where: `MCP server "${name}"`,
        values: { id, name },
      })),
    },
  ];
}

const number = (n: number) => n.toLocaleString('en-US');

function shorten(text: string, most: number) {
  if (text.length <= most + 80) return text;
  return `${text.slice(0, most).trimEnd()} ${SHORTENED}: ${number(text.length - most)} more characters]`;
}

/** Changes every text inside a value. IDs are kept, because the answer refers to them. */
function eachText(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === 'string') return change(value);
  if (Array.isArray(value)) return value.map((entry) => eachText(entry, change));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        ['id', 'kind', 'to', 'next', 'approved', 'rejected'].includes(key)
          ? entry
          : eachText(entry, change),
      ]),
    );
  }
  return value;
}

/** One line for each item, so the message is short and a person can still check it. */
function projectText(sections: Section[], most: number) {
  const parts = sections
    .filter(({ entries }) => entries.length > 0)
    .map(({ heading, entries }) => {
      const lines = entries.map(({ values }) =>
        JSON.stringify(eachText(filled(values), (text) => shorten(text, most))),
      );
      return heading === 'workflow'
        ? `"workflow": ${lines[0]}`
        : `"${heading}": [\n${lines.join(',\n')}\n]`;
    });
  return `{\n${parts.join(',\n')}\n}`;
}

const modeRules: Record<Flow['mode'], string> = {
  command: 'The workflow runs as one command in one chat. Every gate must have the strength "ask".',
  coordinated: 'A coordinator agent runs the steps. Every gate must have the strength "ask".',
  guided:
    'The user starts every agent by hand. So the first step must be an agent, and each agent can be used in one step only. Before a gate with the strength "strict", agents must not have the tools edit, execute or agent, or an MCP server. The step right after such a gate must be an agent.',
};

const format = `Answer with one JSON code block and nothing that is not needed. It has this form:

\`\`\`json
{
  "notes": ["Anything the user should know, in one or two sentences each"],
  "changes": [
    {"do": "add", "type": "agent", "id": "new-1", "name": "Security reviewer", "description": "Checks changes for security problems. Use before a release.", "role": "You review code for security problems.\\n- Read every changed file.", "boundaries": "- Do not edit files.", "outputFormat": "1. Problems, the worst first", "tools": ["read", "search"]},
    {"do": "add", "type": "step", "kind": "agent", "id": "new-2", "agent": "new-1", "task": "Review the changes.", "after": "${EXAMPLE}"}
  ]
}
\`\`\`

These are all the changes that exist. Fields with ? can be left out.

- {"do":"add","type":"agent","id","name","description","role","boundaries"?,"outputFormat"?,"tools"?,"instructions"?:[IDs],"skills"?:[IDs]}
- {"do":"add","type":"instruction","id","name","text","scope":"agents"|"project"|"files","files"?:"src/**/*.ts"}
- {"do":"add","type":"skill"|"command","id","name","description","text"}. A skill is know-how. A command runs only when the user asks for it.
- {"do":"add","type":"server","id","name"}: an MCP server that the user already has
- {"do":"add","type":"step","kind","id","after"?,"branch"?} and, for each kind:
  - "agent": "agent","task","expect"?
  - "prompt": "name","text","expect"?
  - "skill": "skill","task"?
  - "mcp": "server","tool","task"
  - "decision": "question","branches":[{"name","condition"?,"otherwise"?:true,"to"?,"attempts"?}], 2 to 10 branches. The AI decides which one fits.
  - "ask": the same, 2 to 4 branches. The user decides.
  - "gate": "name","checklist":["What to check"],"strength":"ask"|"strict","approved"?,"rejected"?. The workflow waits for approval.
- {"do":"update","type":"agent"|"instruction"|"skill"|"step"|"workflow","id","set":{only the fields that change}}
- {"do":"remove","type":"agent"|"instruction"|"skill"|"server"|"step","id"}. With "from": an agent ID, an item is only taken off that agent.
- {"do":"remove","type":"branch","id","branch"}, with the ID of the step and the name of the branch
- {"do":"attach","type":"instruction"|"skill"|"server"|"tool","agent","id"}. For a tool, "id" is its name.
- {"do":"connect","from","to","branch"?,"attempts"?}. "branch" is the name of a branch, or "approved" or "rejected" for a gate. A new name adds a branch.`;

const rules = [
  'Refer to existing items by their "id" exactly as written above. Give new items IDs such as "new-1".',
  'A new step with "after" is placed on the line behind that step. What came next then follows the new step, so no "connect" is needed.',
  'Removing a step joins the steps around it.',
  'Every step must be reachable from "start", and every way must lead to "end". The first step goes after the step of kind "start".',
  'A branch or a rejected gate can lead back to an earlier step. Give it "attempts", such as 3.',
  'Every agent needs a "description" that says when to use it, and a "role" in Markdown.',
  'Tools are read, search, web, todo, edit, execute and agent. Give edit, execute, agent or an MCP server only when the work is impossible without it. The user decides on each one.',
  'Do not remove a gate, and do not lead around one, unless the request says so.',
  `When you change a text, send the whole new text. Never change a text that contains "${SHORTENED}" or "[line left out by the app]".`,
  // biome-ignore lint/suspicious/noTemplateCurlyInString: the AI has to write exactly this
  'Never write a password, token or key. Write ${NAME} instead.',
  'Change only what the request needs.',
];

/** What the request says about itself, before the words of the user. */
function requestText(project: Project, request: Request): string {
  const text = request.text.trim();
  const flow = mainFlow(project);
  const isEmpty = flow.nodes.length <= 2;
  switch (request.kind) {
    case 'own':
      return text;
    case 'create':
      return [
        `Create a complete workflow that reaches this goal: ${text}`,
        isEmpty
          ? 'Use two to five agents with clearly different jobs, and place all steps between "start" and "end". Add an approval before anything that is hard to undo. Also set the name and description of the workflow.'
          : 'The project already has steps. Use what fits, and add what is missing.',
      ].join('\n\n');
    case 'improve': {
      const { list, id } = request.at;
      const type = { agents: 'agent', instructions: 'instruction', skills: 'skill' }[
        list as 'agents' | 'instructions' | 'skills'
      ];
      return [
        `Improve the text of the ${type ?? 'step'} with the ID "${id}". Make it clear, specific and short, keep its meaning, and change nothing else. Say in "notes" what you improved.`,
        text && `What the user wants to be better: ${text}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    case 'gaps':
      return [
        'Find gaps in this workflow: missing steps, unclear roles, results that nobody checks, work that nobody approves, and cases that no branch covers. Describe each gap in "notes", the most important first. Suggest changes only for the gaps that matter.',
        text && `The user cares most about: ${text}`,
      ]
        .filter(Boolean)
        .join('\n\n');
  }
}

export const canAsk = (request: Request) =>
  request.kind === 'gaps' || request.kind === 'improve' || request.text.trim() !== '';

/**
 * The message for the chat. Long texts are shortened until it fits. With `hide`, lines that look
 * like a secret or an internal address are left out of the project, but never out of the request.
 */
export function buildMessage(
  project: Project,
  request: Request,
  options: { selection?: string[] | undefined; hide: boolean },
): Message {
  const scope =
    request.kind === 'improve'
      ? scopeOfItem(request.at)
      : options.selection
        ? scopeOfSelection(project, options.selection)
        : everything;
  const sections = sectionsOf(project, scope);
  const flagged: Message['flagged'] = [];
  const flag = (where: string, what: Sensitive[]) => {
    const old = flagged.find((item) => item.where === where);
    if (old) old.what = [...new Set([...old.what, ...what])];
    else if (what.length > 0) flagged.push({ where, what });
  };
  flag('Your request', sensitiveIn(request.text));
  const checked = sections.map(({ heading, entries }) => ({
    heading,
    entries: entries.map(({ where, values }) => ({
      where,
      values: eachText(values, (text) => {
        flag(where, sensitiveIn(text));
        return options.hide ? withoutSensitive(text) : text;
      }) as Values,
    })),
  }));

  const write = (most: number) =>
    [
      'You help to design a workflow of AI agents in a visual editor. Do not use any tools, and do not create or edit files. Answer only in this chat: the user copies your answer back into the editor, which reads the JSON in it.',
      `# Request\n\n${requestText(project, request)}`,
      `# The project now\n\n${
        scope === everything ? '' : 'Only part of it has all its texts. The rest is only named.\n\n'
      }\`\`\`json\n${projectText(checked, most)}\n\`\`\``,
      `# Your answer\n\n${format}`,
      `# Rules\n\n${[modeRules[mainFlow(project).mode], ...rules].map((rule) => `- ${rule}`).join('\n')}`,
    ].join('\n\n');

  let text = write(Number.POSITIVE_INFINITY);
  let isShortened = false;
  for (const most of [4000, 2000, 1000, 400, 120]) {
    if (text.length <= MAX_MESSAGE) break;
    text = write(most);
    isShortened = true;
  }
  return { text, flagged, isShortened, isTooLong: text.length > MAX_MESSAGE };
}

/** Asks the same chat for a better answer. The chat still has the project and the format. */
export const correctionMessage = (problems: string[]) =>
  [
    'The editor could not use your last answer completely. These are the problems:',
    [...new Set(problems)].map((problem) => `- ${problem}`).join('\n'),
    'Send the complete corrected answer: one JSON code block with "notes" and "changes", in the same format as before, with every change that is needed and not only the corrected ones. The project has not changed, so use the same IDs.',
  ].join('\n\n');
