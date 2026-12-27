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
    edit/               every change to a project, as pure functions
    compile/            project -> workflow plan, and links from lines to items
    walk/               the walkthrough: ways taken through the workflow plan
    overview/           the overview page and its diagram, as text
    export/             setup scripts, differences between two texts
    templates/          complete projects to start from
    ai/                 message for an AI chat, reading its answer, and its changes with their risks
    targets/
      copilot-harness/  paths, frontmatter, run guide, and the importer that reads the files back
  state/                Zustand store, history, autosave
  storage/              Dexie, project file import and export
  features/
    canvas/  dock/  library/  inspector/  editor/  files/  export/  problems/
    import/  templates/  ai-edit/  walkthrough/  overview/  projects/
  components/ui/        shadcn components
fixtures/<name>/        project.json + expected/ files
```

## Data model

The Zod schemas in `src/core/model/project.ts` are the definition. This is a summary.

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
    agentSizeLimit?: number;        // for the size warning, 10,000 when left out
  };
  agents: Agent[];
  instructions: Instruction[];
  skills: Skill[];                  // slug, title, kind 'skill' | 'prompt', existing?, description, body, argumentHint?, expect?
  mcpServers: McpServer[];          // name, and connection 'existing' | 'command' | 'http'
  flows: Flow[];                    // the first is the main workflow, the rest are sub-flows
  view: { positions: Record<string, { x: number; y: number }> };
};

type Flow = {
  id: string; slug: string; name: string;
  description: string;              // the workflow skill's or coordinator's description
  argumentHint?: string;            // One command skill only
  intro?: string;                   // rules for the whole workflow, e.g. "Do not change any files."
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
  otherTools?: string[];            // imported tool names the app does not know
  extra?: Record<string, Json>;     // imported fields the app has no place for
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
  | { type: 'agent'; agentId: string; title?: string; task: string;
      sendMessage?: string;         // what the user sends to start this step; defaults to the task
      expect?: string;              // "You should get" in the run guide
      closing?: string }            // extra text for the user when the workflow ends here
  | { type: 'prompt'; title: string; text: string; expect?: string }  // may contain {{variables}}
  | { type: 'skill'; skillId: string; task?: string; expect?: string }
  | { type: 'mcp'; serverId: string; tool: string; task: string; expect?: string }
  | { type: 'decision'; question: string }                 // 2-10 outgoing branches
  | { type: 'ask'; question: string }                      // 2-4 outgoing choices
  | { type: 'gate'; title: string; checklist: string[]; strength: 'ask' | 'strict' }
  | { type: 'subflow'; flowId: string }
);

type FlowEdge = {
  id: string; from: string;
  to?: string;                      // left out while a branch leads nowhere, which blocks export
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
| Instruction | Attaches | Creates a repository or file-pattern instruction, shown as a card outside the flow | - |
| Prompt | Attaches; its text is written into the agent | Creates a prompt step | Inserts a step |
| Skill | Attaches as knowledge | Creates a skill step | Inserts a step |
| Tool | Enables | - | - |
| MCP tool | Enables | Creates an MCP step | Inserts a step |
| Gate, Decision, Ask user, Sub-flow | - | Creates the node | Inserts it |

Invalid targets are dimmed during the drag and give a one-line reason.

## Run modes

| Mode | How it runs | Best for | Approval strength |
|---|---|---|---|
| **One command** (default) | Exports a `/workflow-name` skill. One chat follows the steps and starts agents as subagents | Everyday workflows. | Ask only |
| **Guided** | You start each agent. Each one ends by naming the next agent and the message to send | Work that needs real approval | Ask or Strict |
| **Coordinated** | A generated coordinator agent delegates the steps and stops at each gate to ask | Longer workflows with limited tools per agent | Ask only |

In every mode the model reads the steps and follows them. No engine guarantees the path.

**In Guided mode**, consecutive steps that are not agents (prompt, skill, MCP, decision, ask user) are written into the agent before them. If a flow starts with one, the validator asks for an agent first. If one of them is a decision or a question, the agent gets them as numbered steps under "When you finish", and each branch says which agent is next.

**Strict gate rules**

1. Guided mode only. In One command mode the running chat keeps its own tools. In Coordinated mode the coordinator has the `agent` tool, and Copilot has no field that limits which subagents it starts, so it could start a general-purpose agent that edits. Offer to switch to Guided. Compatibility test 10 checks this; if the coordinator is blocked every time, propose a plan change before allowing Strict there.
2. Agents before the gate must not have `edit`, `execute`, `agent` or any MCP tool. This is an error (V09), because the app cannot tell whether an MCP tool changes something. If such an agent is needed, use an Ask gate.
3. Every agent reachable only after a Strict gate gets `disable-model-invocation: true`, so another agent cannot start it.
4. An agent used both before and after a Strict gate is an error. Suggest duplicating it.
5. The step right after a Strict gate must be an agent. Otherwise the agent before the gate would do it, which is the same error.

"Before" means: it can run without the approval, and the gate can come after it, including through loops. An agent that can also be reached without passing a Strict gate is not protected, because the workflow does not ask for approval there.

**One agent, several steps.** In Guided mode the task and the "next agent" text live in the agent's file, so an agent used in two steps would have two conflicting endings. That is an error (V19) with a one-click fix: duplicate the agent. Going back to the same step after a rejection is not a second use. In the other modes the task lives in the workflow skill or the coordinator, so reuse is fine.

**Prompts not used in the flow** are listed in the run guide as optional commands before step 1.

**Sub-flows** are one level deep. In One command and Coordinated modes, a sub-flow is written where it is used: a step 3 with its own steps 3.1, 3.2 and so on. Its End leads to the step after it. In Guided mode its steps are joined into the main flow, so a sub-flow with an agent can be used only once there (V19). Sub-flows cannot contain Strict gates (V16). A sub-flow that no step uses is not exported or checked.

**Groups** exist only on the canvas. The compiler never reads them.

## Editing rules

- Each way out of a step has one next step, so a new line from it replaces the old one.
- A line that closes a loop puts a limit of 3 attempts on the last branch in that loop. Without a branch there, the line is refused. A limit on a line outside a loop has no effect.
- Edits to steps apply to the workflow on the canvas. Which sub-flow is open is not part of the document. Undo opens the workflow it changes.
- Step IDs are unique in the whole project, because positions are stored by step ID.
- A step that is inserted between two steps of a group, or dropped in its area, joins the group. Deleting a group keeps its steps. A group without steps disappears.
- Deleting a sub-flow from the library also deletes the agents that only it used. Taking its step off the canvas keeps the sub-flow in the library.
- A branch belongs to its decision or question. Deleting its line, or the step it leads to, leaves the branch open with its name and condition, and export is blocked until it leads somewhere.
- A new gate sends rejected work back to the nearest step before it, at most 3 times. It starts as Ask. Choosing Strict outside a Guided workflow offers to switch the run mode; both changes are one undo step.
- Removing a step joins the steps around it. For a decision, question or gate, the first branch or the approval is joined. An agent is removed with its last step.
- An instruction card means "whole project" or "matching files". Attaching a whole-project instruction to an agent takes it off the canvas, so the agent does not get the text twice.
- Copying a step copies its agent but shares its instructions and skills.
- A field never puts anything into the project that could not be opened again. A file name that is taken, or a value for an MCP server that looks like a secret, stays in the field with a reason until it is corrected.
- A new MCP step or server starts with placeholder names such as `{{MCP_SERVER}}`, which the run guide lists. An agent gets every tool of a server it is given, and can be narrowed to some.
- An instruction that starts to apply to the whole project is detached from its agents.
- Saving a prompt step as a command puts the text in the library as a Prompt, and the step uses it.

## Compiler

`compile(project) -> { files: { path, content }[], problems, preview, steps }`. `files` is empty when a problem is an error.

- `preview` has the same files even when there are errors, so a draft can be read. Each part of a file names the item it came from. The Files view, the size per part and the placeholder list all use these links.
- `steps` are the steps of the run guide as data, for the run panel.
- A problem names the item it is about and the fixes that are safe for it. A fix is a normal edit, so it can be undone.

1. Validate. Errors block export; warnings do not.
2. Order steps from Start, each one before the steps it leads to. Loops are allowed only on `rejected` or `branch` edges with `maxAttempts`. Join sub-flows here, so later stages see one flow.
3. Build each agent body in this order: role, boundaries, attached instructions, attached prompts, skills to use, task per step, output format, next step.
4. Render frontmatter with the `yaml` library, never by joining strings.
5. In One command mode, write the workflow skill with numbered steps. Every step says where to go next. In Coordinated mode, write the same steps into the coordinator.
6. Build the run guide and the walkthrough from the same workflow plan, so they cannot disagree with the agents.

A workflow is never exported without its gates or branches. Steps that are not connected block export.

`src/core` imports its own files with the `.ts` ending, so Node can run it directly: `npm run compile -- <project.json> <empty folder>`.

## Walkthrough and overview

- **Walkthrough:** a list of the ways taken through the workflow plan, nothing more. Going back leaves out the last one. It never changes the project, and any change to the project closes it.
- What a step says (active agent, tools, message) comes from the target profile, partly from the same functions as the run steps. See `Explain` in `targets/target.ts`.
- A limit is counted over the whole walk. When a way is chosen once more than its limit, the walk stops there.
- **Overview:** `renderOverview` turns a project into one page of text. The app shows that page in a frame that cannot run scripts, and the saved file, image and print use the same page.
- The diagram is drawn from the saved positions without a browser, so text widths are estimated.
- Everything that looks like a secret (V05) is hidden before the page is made. Server settings and unknown fields are never shown.
- Permissions come from the tool list. An agent with `execute` can also change files and reach outside. With an MCP tool or an unknown tool, the answer is "Maybe", never "No".
- The saved file has the typeface in it and a policy that forbids loading anything.

## Export

- The files on screen, in the ZIP, in the folder and in the script are the same compiled files.
- **Folder:** the app compares first and lists new, equal and different files. It replaces only the files the user ticks, and not one that changed after the comparison.
- **Setup script:** it checks every path first. If one exists, it writes nothing. The downloaded PowerShell file starts with a byte order mark, because Windows PowerShell would otherwise read it in the system's old encoding.
- **Merging instructions:** pasted text gets the marked block, or its old block is replaced. The rest is unchanged. The app never writes `copilot-instructions.md`.

## Round trip

Export adds `agentloom.project.json` only when the user ticks "include project file". The importer uses it when present. Otherwise it parses the Markdown and makes a best effort: unknown frontmatter fields are preserved and written back, and body text it cannot classify goes into the agent's role.

**How the importer works.** It turns the files into a project, or brings them into one:

1. Find the files by their place in `.github`. Everything else is ignored.
2. Choose what to start from: the project file if there is one, the open project if the user wants, or a new project.
3. Export that project in memory and compare. An equal file changes nothing. For a different one, only what differs between the two is applied, so the workflow, the IDs and everything the file does not show stay as they are.
4. Export again. Lines that still differ from the file are shown as "cannot be brought back". This happens with text that the workflow writes, such as "When you finish".

- Without a project, the text of an agent is split at our own headings, but only when the parts give exactly the same text again. Otherwise all of it is the role.
- A text field that starts with its own `# Heading` is exported without ours.
- `extra` exists on agents, instructions, skills and MCP servers. Fields the app writes itself always win.
- The same instruction in several agents becomes one item. If the texts differ, both are kept.
- A file that is broken is reported and skipped. The open project changes only when the user agrees, as one undo step.
- Text from files is only shown as text. A ZIP is unpacked in memory, only the files that are needed, at most 1 MB each.

## Edit with AI

The app makes a message, the user carries it to any AI chat and brings the answer back. Nothing is sent from the app.

1. `message.ts` writes the request, the project and the list of possible changes. IDs are the real ones, so an answer still fits after a reload. What is not selected is only named.
2. `read.ts` finds the JSON in the answer, whatever text is around it. Each change is checked with Zod on its own, so one mistake does not spoil the rest. An answer that was cut off is refused.
3. `units.ts` splits the changes, so that `edit`, `execute` and `agent` are always changes of their own.
4. `apply.ts` applies the chosen ones in an order that works: items, steps, updates, attachments, removals, lines. After each one the project is checked against its schema. If that fails, the change is left out.
5. `risks.ts` compares the project before and after. A step is held back by a gate if it can be reached only through its approval. If it can be reached without it afterwards, that is a risk.
6. `review.ts` gives the list for the user. A risk that no single chosen change explains must be confirmed separately.

The five operations are add, update, remove, attach and connect. They cannot change project settings. An accepted answer is one store action, so it is one undo step.

## Personal library

An item is stored with everything it needs as a small project of its own, so it is checked and migrated like any other. Adding it to a project makes a copy. What the project already has with the same content is used, not copied.

## Storage

- IndexedDB, saved shortly after each change
- Each save checks that no other tab saved the project first. If one did, saving pauses and the user chooses a version, so nothing is overwritten
- "Download project" gives one JSON file for backup
- The personal library is a second table in the same database
- `schemaVersion` with migrations from the first release
