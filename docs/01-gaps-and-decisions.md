# Gaps and decisions

**Verdict:** the idea is sound. Copilot customizations are plain text files, so a separate app can generate them and nothing needs installing at work. The biggest risks are organization policy and Copilot's changing formats, not the canvas.

## A. Could stop the project: check first

### A1. Your organization may block custom files
An administrator can restrict Copilot customizations to approved plugins (`ChatStrictPluginOnlyCustomization`). That blocks standalone agents, skills and instructions, and defeats the export. `ChatAgentMode` set to false hides the Agent option but, according to the VS Code docs, does not remove the Copilot harness, so it may not block you.
**Action:** run `compat-test/` at work before building anything.

### A2. Moving files from a personal laptop to work
ZIP downloads, personal GitHub or USB may be blocked or against policy.
**Decision:** the app is a static web page that keeps data in the browser. If policy allows, it can be opened in the work browser, so nothing has to be transferred. Each generated file also has a Copy button.
**Action:** confirm which route your organization allows.

### A3. Confidentiality
Instructions describing internal systems would sit on a personal laptop.
**Decision:** no backend and no network calls. Keep internal names, URLs and code out of the app; write `{{PLACEHOLDER}}` and fill it in at work. The run guide lists every placeholder left.

## B. Where the original idea does not match Copilot

### B1. "Prompt files" are being removed
VS Code marks `.prompt.md` as legacy. It runs only in the Local harness, which is due for removal in February 2027. The Copilot harness does not load it.
**Decision:** the canvas still has a Prompt item, but it exports as a skill you run with `/name`.

### B2. Not everything is Markdown
Agents, instructions, prompts and skills are Markdown. MCP server definitions must be JSON, and enforced hooks need JSON plus a script.
**Decision:** default export is Markdown only. `.mcp.json` is an opt-in extra. Hooks are not in v1.

### B3. An approval gate is not automatically enforced
Text such as "stop and ask me" is a request the model can ignore. There are three strengths:

| Gate | How it works | Strength |
|---|---|---|
| Ask | The agent is told to stop and wait | Weak: depends on the model |
| Strict | Work before the gate is done by agents without edit, terminal, subagent or MCP tools. Agents after the gate cannot be started by another agent; you start them yourself | Strong, Markdown only |
| Hook | A script intercepts tool calls | Strongest, but needs JSON, a script and organization permission. Later |

**Decision:** the canvas shows each gate's strength. Strict needs Guided mode. In a One command workflow the running chat keeps its own tools, and a coordinator could start a general-purpose agent that edits. Agents before a Strict gate may not have edit, terminal, subagent or MCP tools.

### B4. Handoff buttons are not dependable yet
In the Copilot harness, handoffs are experimental and off by default (`chat.agentHost.handoffs.enabled`). The setting appeared in VS Code 1.151 in December 2026, so your work version may not have it.
**Decision:** by default each agent finishes by saying which agent to pick next and what to type. Handoff buttons are an option in project settings.

### B5. Instructions cannot be scoped to one agent
Files in `.github/instructions/` apply by file pattern, for every agent. No setting says "only for this agent".
**Decision:** an instruction dropped on an agent is written into that agent's file. The same instruction on three agents is edited once and written three times. Repository-wide and file-pattern instructions are separate choices.

### B6. A workflow is guidance, not a program
Copilot has no engine that runs a graph. The model reads the steps and follows them, so branches and loops are not guaranteed.
**Decision:** v1 supports sequence, decisions, questions, gates, sub-flows and retry with a limit. The app never claims guaranteed execution.

## C. Missing requirements, now added

| Gap | Why it matters | Where |
|---|---|---|
| Import existing files | You will edit files at work. Without import, the next export loses those edits. Until Phase 7, make changes in the app only | Phase 7 |
| Overwrite protection | The project may already have `copilot-instructions.md`. The merge file has its own name from Phase 2; the rest comes in Phase 6 | Phases 2, 6 |
| Validation | A wrong skill name makes the skill fail silently | Phase 6 |
| Model list | Your models are limited, so a hard-coded model may not exist. Default is no model, meaning whatever is selected in chat | Phase 4 |
| Tool names | The app cannot see your work tools, so MCP servers are entered by name | Phase 4 |
| Instruction size | Long text crowds the context, so show size per agent | Phase 6 |
| Backup | Browser storage can be cleared, so projects export as one file | Phase 3 |
| Format changes | Copilot releases often, so formats live in one module with a "last verified" date | Phase 2 |
| Undo, copy, search | Expected in any canvas tool | Phase 3 |
| Templates | Avoids starting from an empty canvas | Phase 7 |

### C2. Limits of a web page

| Not possible | Because | Our answer |
|---|---|---|
| Run a workflow with one button | It has no access to Copilot | Run guide, copyable commands, walkthrough |
| Edit with a connected AI tool | It has no connection to one | Copy and paste loop with any AI chat (Phase 8) |
| Browse installed skills and MCP servers | It cannot read the work machine | Enter names once and reuse them from the library |
| Save into the project | Browsers limit file access | ZIP, copy, folder write where supported, or a setup script |

## D. Original work

AgentLoom is written from scratch. [The feature list](06-features.md) says what is included and left out, and the rule for not reusing code or assets from other tools.

## E. Questions for you

| # | Question | Assumed until you answer |
|---|---|---|
| Q1 | Did the compatibility test pass? Which VS Code version is at work? | Passes, recent version, Copilot harness available |
| Q2 | How may files move to the work machine? | **Answered 28 December 2026:** the owner copies the ZIP across by hand. The app is not opened in the work browser |
| Q3 | Are MCP servers allowed at work? Which ones? | Not allowed, so the JSON extra is off |
| Q4 | Which models appear in your picker? | Unknown, so no model is written |
| Q5 | Is the GitHub repository private? | Private |
| Q6 | Is the tool only for you, or for your team later? | Only you |
| Q7 | Final name? | AgentLoom |
| Q8 | Is One command the right default, or do you usually need enforced approvals? | One command, with an offer to switch when a Strict gate is added |
