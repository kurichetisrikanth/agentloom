# Copilot target specification

**Profile:** `copilot-harness`. **Checked against the live official docs:** 27 December 2026, at the start of Phase 2. The agent, subagent and migration pages were read again for Phase 5. The MCP and migration pages were read for Phase 6. The prompt file, instruction, migration, agent, MCP and tool alias pages were read for Phase 7. The hook and policy pages were not needed yet, so read them before the phase that uses them.

VS Code runs agents through a "harness". The older **Local** harness is deprecated and due for removal in February 2027. This profile targets the **Copilot** harness only. If the compatibility test shows your work version offers only Local, stop and add a `local-legacy` profile to the plan.

## Files

| Canvas item | Exported to | Format |
|---|---|---|
| Agent | `.github/agents/<slug>.agent.md` | Markdown |
| Instruction, attached | Inside the agent's file | Markdown |
| Instruction, repository-wide | `MERGE-copilot-instructions.md` at the ZIP root: a block to merge into `.github/copilot-instructions.md` | Markdown |
| Instruction, file pattern | `.github/instructions/<slug>.instructions.md` | Markdown |
| Skill | `.github/skills/<slug>/SKILL.md`. Nothing for a skill that already exists at work: agents and steps refer to it by name | Markdown |
| Prompt | `.github/skills/<slug>/SKILL.md`, manual only. If attached to an agent, its text is also written into that agent's file | Markdown |
| Tools | `tools` in the agent | - |
| MCP server (opt-in) | `.mcp.json` at the project root | JSON |
| Workflow, One command | `.github/skills/<flow>/SKILL.md`, manual only | Markdown |
| Workflow, Guided | Text in the agents | Markdown |
| Workflow, Coordinated | `.github/agents/<flow>-coordinator.agent.md` | Markdown |
| Run guide | `AGENT-RUN-GUIDE.md` at the ZIP root | Markdown |

VS Code treats any `.md` in `.github/agents/` as an agent. Put nothing else there.

## Agent file

```markdown
---
name: Planner
description: Creates an implementation plan without changing files. Use before any coding.
tools: ['read', 'search']
---
Instructions in Markdown.
```

| Field | Use |
|---|---|
| `name` | Display name |
| `description` | **Required.** Also how other agents decide to use it |
| `tools` | Always write it, so access is explicit |
| `model` | Leave out unless the user picks one. Text or an ordered list |
| `skills` | List of skill names to load into the agent's context. Never list a Prompt: it is manual only, and whether an agent can load it is undocumented |
| `user-invocable` | `false` hides it from the picker |
| `disable-model-invocation` | `true` stops other agents starting it |

Do not emit: `agents`, `argument-hint` and frontmatter `handoffs` (Local only, or deprecated), `infer` (deprecated), `mcp-servers`, `model-policy`, `github`, `deferred-tool-loading`, `strict-tools-list` and `include-custom-instructions` (accepted, but not forwarded by VS Code), `hooks` (not in v1).

`strict-tools-list` is described as leaving out "standard required tools that aren't explicitly listed". This suggests an agent may keep a few standard tools that its `tools` list does not name. Compatibility tests 3 and 8 check whether that weakens a Strict gate.

Because `agents` is Local only, a coordinator cannot be limited to certain subagents by a field. Say it in the text, and rely on `disable-model-invocation` for protection.

### Tool names

| Name | Allows |
|---|---|
| `read` | Read files |
| `search` | Search the project |
| `edit` | Change files |
| `execute` | Run terminal commands |
| `web` | Fetch web content |
| `agent` | Start subagents |
| `todo` | Keep a task list |
| `<server>/*` | Every tool of an MCP server |
| `<server>/<tool>` | One tool of an MCP server |

Do not use `#file:` or `#tool:` in agent bodies; the Copilot harness does not support them. Use Markdown links and the `tools` field.

### Reserved placeholders

Copilot fills these in itself inside agent files, and they are case-sensitive: `{{cwd}}`, `{{homedir}}`, `{{configDir}}`, `{{grepToolName}}`, `{{globToolName}}`, `{{shellToolName}}`, `{{shellCommandExamples}}`. A variable must not use one of these names. The editor also marks other `{{names}}` in agent files as unknown; that is only a hint.

Our own convention: `{{UPPER_CASE}}` is a placeholder to fill in at work before use. Any other `{{name}}` is a variable the agent fills from the conversation.

## Skill file

```markdown
---
name: write-release-notes
description: Drafts release notes from merged changes. Use when asked for release notes.
---
Steps in Markdown.
```

- `name`: required, lowercase letters, numbers and hyphens, at most 64 characters, **identical to the folder name**. An invalid name fails silently.
- `description`: required, at most 1024 characters. Say what it does and when to use it.
- `argument-hint`: optional hint text. It does not pass values.
- `disable-model-invocation: true`: runs only as `/name`. Always set for Prompt items.
- `user-invocable: false`: hidden from the `/` menu.
- `context: fork` is experimental. Do not emit it in v1.

## Workflow skill (One command)

See `fixtures/triage-bug/expected/` for a complete example. Rules:

- Number the steps. End each with "go to step N" or "finish".
- Name the exact agent to start as a subagent, and say what to do if it cannot be started.
- When a step starts an agent, list the agents it may start before the steps, and forbid a general-purpose agent, also under the same name. In a test on 28 December 2026 (Copilot CLI 1.0.129), Copilot once started a general-purpose agent named after the real one, so the tool limits of the real one did not apply. No field enforces this rule; it only lowers the risk.
- For a decision, list every branch and require the choice to be stated with a reason.
- For Ask user and Ask gates, say "stop and wait for the answer".
- For loops, state the attempt limit and what happens when it is reached.
- `{{variables}}` are filled from the conversation. List them at the top and ask for any that are missing. Copilot does not substitute them.

## Instruction files

```markdown
---
applyTo: 'src/**/*.ts'
---
Rules in Markdown.
```

`applyTo` is a pattern relative to the workspace root. It applies to every agent, not one.

Repository-wide text goes in `.github/copilot-instructions.md`, which needs no frontmatter. Never export a file at that path, because unzipping could replace an existing one. Export `MERGE-copilot-instructions.md` at the ZIP root, holding a block the user merges:

```markdown
<!-- agentloom:start project-name -->
...
<!-- agentloom:end project-name -->
```

## MCP servers (opt-in)

```json
{
  "mcpServers": {
    "exampleServer": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "example-mcp-server"],
      "env": { "API_TOKEN": "${API_TOKEN}" },
      "tools": ["*"]
    },
    "exampleRemote": { "type": "http", "url": "https://example.com/mcp", "tools": ["*"] }
  }
}
```

- `.mcp.json` at the project root supports local commands (`stdio`) and HTTP. `sse` is deprecated.
- The docs do not list which fields are required. We write every field their examples have. `tools` makes the server's tools available; it does not skip approvals.
- `${NAME}` is documented for `command`, `args`, `env` and header values. Whether it works in `url` is not documented.
- The docs advise server names without spaces or special characters, in camelCase.
- Copilot reads `${NAME}` from the environment of the machine it runs on. The run guide lists the names to set.
- An existing `.mcp.json` must be merged by hand, so the run guide says to add the entries under `mcpServers`.
- Use `${NAME}` for secrets. `$NAME` is treated as plain text, and `${input:...}` does not work in the Copilot harness.
- Most users at work will reference a server that already exists. In that case write only `<server>/*` or `<server>/<tool>` in `tools` and no JSON.

## Handoffs

**`manual` (default).** End the agent body with:

```markdown
## When you finish
1. Summarize the result under the heading "Handover".
2. Stop. Do not start the next step yourself.
3. Tell the user: "Next: review the Handover. To continue, select the **Implementer** agent and send: `Implement the approved plan above.`"
```

**`tool` (experimental).** Add `request_agent_handoff` to `tools`, and tell the agent to call it. Its `handoffs` field holds 1 to 5 choices, each with `label`, `agent` and `prompt`. `agent` is the name of an agent the user can select, ignoring case. The docs do not say whether that is the display name or the file name; we write the display name. Requires `chat.agentHost.handoffs.enabled`, and the run guide must say so. The docs call it experimental, and say the prompt is sent after the user confirms.

The tool works only in the chat the user started, not in a subagent. The agent text always repeats the next step in words, because the setting may be off. A rejection has no button: the user has to write what to change.

## Coordinator (Coordinated)

- Tools: `read`, `search`, `agent` and `todo`, plus the MCP tools its own steps name. Never `edit` or `execute`: work that changes files belongs to an agent.
- `disable-model-invocation: true`, so only the user starts it.
- Its text lists the agents it may start and forbids general-purpose ones. No field enforces that.

## Run guide contents

1. Files to copy and where, and which ones may already exist. Say to extract the ZIP into an empty folder first, compare, then copy
2. Placeholders still to fill in
3. Settings needed, if any
4. Check: run **Chat: Open Customizations**. Each agent and skill should be listed. This shows they were found, not that they work
5. Steps in order: start a new chat with **Copilot** as the session target, pick agent X, send message Y, expect Z
6. For One command workflows: type `/workflow-name` followed by the request, then what to expect at each question
7. Approval points, what to check at each, and each gate's strength
8. How to go back when you reject
9. Troubleshooting: not listed, wrong tool names, blocked by policy (**Developer: Policy Diagnostics**)

## Reading files

The importer reads these places. It ignores everything else.

| Path | Becomes |
|---|---|
| `.github/agents/*.md`, and older `.github/chatmodes/*.chatmode.md` | Agent |
| `.github/skills/<slug>/SKILL.md` | Skill, or Prompt when `disable-model-invocation` is `true` |
| `.github/prompts/*.prompt.md` | Prompt |
| `.github/instructions/**/*.instructions.md` | Instruction for matching files |
| `.github/copilot-instructions.md`, `MERGE-copilot-instructions.md` | Instructions for the whole project |
| `.mcp.json` | MCP servers |
| `agentloom.project.json` | The whole project, with its workflow |

- **Unknown fields are kept** and written back after the fields we know. "Do not emit" above is about what we generate. Only `agents`, `handoffs`, `argument-hint` and `model-policy` are dropped from agent files, and the report names them. `infer: false` becomes `disable-model-invocation: true`.
- **Tools:** documented aliases (`shell`, `Grep`, `Task` and so on, ignoring case) become the main name. `server/tool` becomes an MCP tool. Any other name, such as `search/codebase` or `*`, is kept as it is. An agent without `tools` can use everything, which is the same as `*`.
- **Prompt files** have `name`, `description`, `argument-hint`, `agent`, `model` and `tools`. A skill cannot hold the last three. `${input:name}` becomes `{{name}}`.
- **MCP entries** can also have `headers`, `cwd`, `tools` and `oauthClientId`, and the type `sse`. All are kept. A value that looks like a secret is replaced by `${NAME}` and never stored.
- A text that starts with its own top-level heading is written without ours. This keeps an imported file as it was.

## Validation rules

| ID | Level | Rule |
|---|---|---|
| V01 | Error | Agent has no description or role |
| V02 | Error | Two items would create the same path, or two MCP servers have the same name (compare ignoring case) |
| V03 | Error | Skill name is not lowercase letters, numbers and hyphens, or is over 64 characters |
| V04 | Error | Skill description is missing, or over 1024 characters. Does not apply to a skill that already exists at work |
| V05 | Error | Text looks like a secret |
| V06 | Error | Step cannot be reached, a step or branch leads nowhere, or a loop has no limit |
| V07 | Error | Agent used on both sides of a strict gate |
| V08 | Error | File-pattern instruction has an empty pattern |
| V09 | Error | Agent before a strict gate has `edit`, `execute`, `agent`, an MCP tool, or an imported tool this app does not know |
| V10 | Warning | Agent has every tool enabled |
| V11 | Warning | Model is not in the project's allowed list |
| V12 | Warning | Generated agent file is over the size limit in settings (start at 10,000 characters; our guideline. V20 is the documented limit) |
| V13 | Warning | Placeholders remain |
| V14 | Warning | Experimental handoffs are on |
| V15 | Info | Item is not used anywhere |
| V16 | Error | Strict gate anywhere except a Guided main workflow |
| V17 | Error | Sub-flow inside a sub-flow, a missing sub-flow, or a sub-flow without steps |
| V18 | Error | Guided workflow starts with a step that is not an agent |
| V19 | Error | Agent used in more than one step of a Guided workflow. If V07 also applies, show only V07 |
| V20 | Error | Agent text over 30,000 characters, the maximum in GitHub's custom agent reference |
| V21 | Warning | Agent text uses a variable name that Copilot fills in itself, such as `{{cwd}}` |
| V22 | Warning | Instruction, prompt or skill has no text |
| V23 | Error | Decision without 2 to 10 branches, or question without 2 to 4 choices. A branch has no name, two have the same name, or two are "otherwise" |
| V24 | Warning | A step asks its agent to use an MCP tool that is not enabled for it |
| V25 | Warning | A step starts an agent as a subagent, but its imported file says other agents cannot start it |

## Sources

- Agents: https://code.visualstudio.com/docs/agents/reference/custom-agent-file-reference
- Agent limits and tool names: https://docs.github.com/en/copilot/reference/custom-agents-configuration
- Subagents: https://code.visualstudio.com/docs/agents/run/subagents
- Skills: https://code.visualstudio.com/docs/agents/reference/agent-skills-reference
- Prompt files: https://code.visualstudio.com/docs/agent-customization/prompt-files
- Instructions: https://code.visualstudio.com/docs/agent-customization/custom-instructions
- MCP: https://code.visualstudio.com/docs/agents/reference/mcp-configuration
- Migration from Local: https://code.visualstudio.com/docs/agent-customization/migrate-customizations
- Hooks: https://docs.github.com/en/copilot/reference/hooks-reference
- Organization policies: https://code.visualstudio.com/docs/enterprise/manage-ai-settings
