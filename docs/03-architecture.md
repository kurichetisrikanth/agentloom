# Architecture

```
  Dock / Canvas / Inspector
          | store actions
          v
   Project document  <---- Importer <---- existing .github files
          |
          +--> Validator --> problems shown on canvas
          |
          +--> Compiler (target profile) --> virtual files
                                               |--> live preview
                                               |--> ZIP / copy
                                               +--> run guide
```

The project document is the source of truth. The canvas is one view of it, and the generated files are another.

## Folders

```
src/
  core/                 pure TypeScript, no React or browser APIs
    model/              Zod schemas, types, migrations
    validate/           rules, each with an ID
    compile/            project -> workflow plan
    targets/
      copilot-harness/  paths, frontmatter, run guide, parser
  state/                Zustand store, history, autosave
  storage/              Dexie, project file import and export
  features/
    canvas/  dock/  library/  inspector/  files/  export/
    import/  templates/  ai-edit/  walkthrough/  overview/
  components/ui/        shadcn components
fixtures/<name>/        project.json + expected/ files
```

## Data model (sketch, finalized in Phase 2)

```ts
type Project = {
  schemaVersion: 1;
  id: string;
  name: string;
  target: {
    profile: 'copilot-harness';
    handoff: 'manual' | 'tool';     // 'tool' = experimental buttons
    allowedModels: string[];        // typed in by the user
    includeMcpJson: boolean;        // default false
  };
  agents: Agent[];
  instructions: Instruction[];
  skills: Skill[];                  // Prompt = skill with kind 'prompt'
  mcpServers: McpServer[];
  flows: Flow[];                    // the first is the main workflow, the rest are sub-flows
  view: { positions: Record<string, { x: number; y: number }> };
};

type Flow = {
  id: string; slug: string; name: string;
  mode: 'command' | 'guided' | 'coordinated';
  nodes: FlowNode[]; edges: FlowEdge[]; groups: Group[];
};

type Agent = {
  id: string;
  slug: string;                     // file name
  name: string;
  description: string;
  role: string;                     // Markdown
  instructionIds: string[];         // ordered
  skillIds: string[];
  tools: BuiltInTool[];
  mcp: { serverId: string; tools: '*' | string[] }[];
  model?: string;
  outputFormat?: string;            // what it must hand over
  boundaries?: string;              // what it must not do
};

type Instruction = {
  id: string; slug: string; title: string; body: string;
  scope:
    | { type: 'attached' }                   // written into agents that use it
    | { type: 'repository' }                 // copilot-instructions.md block
    | { type: 'files'; applyTo: string };    // .instructions.md
};

type FlowNode = { id: string; groupId?: string } & (
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'agent'; agentId: string; task: string }
  | { type: 'prompt'; text: string }                       // may contain {{variables}}
  | { type: 'skill'; skillId: string; task?: string }
  | { type: 'mcp'; serverId: string; tool: string; task: string }
  | { type: 'decision'; question: string }                 // 2-10 outgoing branches
  | { type: 'ask'; question: string }                      // 2-4 outgoing choices
  | { type: 'gate'; title: string; checklist: string[]; strength: 'ask' | 'strict' }
  | { type: 'subflow'; flowId: string }
);

type FlowEdge = {
  id: string; from: string; to: string;
  kind: 'next' | 'approved' | 'rejected' | 'branch';
  label?: string;
  condition?: string;               // plain language, on decision branches
  otherwise?: boolean;
  maxAttempts?: number;             // required on edges that loop back
};

type Group = { id: string; title: string; collapsed: boolean };   // visual only
```

An agent is a definition. A step uses an agent, so one agent can appear in several steps. Prompt, skill and MCP nodes in a flow are steps; the same items dropped on an agent are attachments.

## What can be dropped where

| Item | On an agent | On empty canvas | On a flow edge |
|---|---|---|---|
| Agent | - | Creates agent and step | Inserts a step |
| Instruction | Attaches | Creates a repository or file-pattern instruction | - |
| Prompt | Attaches as a skill | Creates a prompt step | Inserts a step |
| Skill | Attaches as knowledge | Creates a skill step | Inserts a step |
| Tool | Enables | - | - |
| MCP tool | Enables | Creates an MCP step | Inserts a step |
| Gate, Decision, Ask user, Sub-flow | - | Creates the node | Inserts it |

Invalid targets are dimmed during the drag and give a one-line reason.

## Run modes

| Mode | How it runs | Best for | Approval strength |
|---|---|---|---|
| **One command** (default) | Exports a `/workflow-name` skill. One chat follows the steps and starts agents as subagents | Everyday workflows. Closest to CC Workflow Studio | Ask only |
| **Guided** | You start each agent. Each one ends by naming the next agent and the message to send | Work that needs real approval | Ask or Strict |
| **Coordinated** | A generated coordinator agent delegates the steps. It stops at the first Strict gate, and the rest continues as Guided | Longer workflows with limited tools per agent | Ask or Strict |

In every mode the model reads the steps and follows them. No engine guarantees the path.

**In Guided mode**, consecutive steps that are not agents (prompt, skill, MCP, decision, ask user) are written into the agent before them. If a flow starts with one, the validator asks for an agent first. A decision becomes several possible "next agent" lines.

**Strict gate rules**

1. Not available in One command mode, because the chat running the workflow keeps its own tools. Offer to switch to Guided.
2. Agents before the gate that are not meant to change files must not have `edit` or `execute`. The validator warns if they do.
3. Every agent reachable only after a Strict gate gets `disable-model-invocation: true`, so another agent cannot start it.
4. An agent used both before and after a Strict gate is an error. Suggest duplicating it.

**Sub-flows** are one level deep. In One command and Coordinated modes, a sub-flow is written as a nested list of steps where it is used. In Guided mode its steps are joined into the main flow. Sub-flows cannot contain Strict gates.

## Compiler

`compile(project) -> { files: { path, content }[], warnings }`

1. Validate. Errors block export; warnings do not.
2. Order steps from Start. Loops are allowed only on `rejected` or `branch` edges with `maxAttempts`. Join sub-flows here, so later stages see one flow.
3. Build each agent body in this order: role, boundaries, attached instructions, skills to use, task per step, output format, next step.
4. Render frontmatter with the `yaml` library, never by joining strings.
5. In One command mode, write the workflow skill with numbered steps. Every step says where to go next.
6. Build the run guide and the walkthrough from the same workflow plan, so they cannot disagree with the agents.

## Round trip

Export adds `agentloom.project.json` only when the user ticks "include project file". The importer uses it when present. Otherwise it parses the Markdown and makes a best effort: unknown frontmatter fields are preserved and written back, and body text it cannot classify goes into the agent's role.

## Storage

- IndexedDB, saved shortly after each change
- "Download project" gives one JSON file for backup
- `schemaVersion` with migrations from the first release
