# Reference: CC Workflow Studio

CC Workflow Studio is a VS Code extension with a drag-and-drop workflow canvas. AgentLoom offers a similar experience as a separate web app, written from scratch, with VS Code Copilot as its main target.

Feature list taken on 27 December 2026 from the public repository (version 3.36.0, last commit 2 August 2026).

## Written from scratch

The extension is licensed under AGPL-3.0; its core, CLI and MCP packages are MIT. To keep AgentLoom independent:

- Do not open, copy or translate its source code. Work from this document.
- Do not copy its text, icons, templates, colours, name or logo.
- Similar ideas, such as nodes, a palette and a properties panel, are common to this kind of tool. Design our own version of each.

This is a working rule, not legal advice.

## Nodes

| CC Workflow Studio | AgentLoom | Phase |
|---|---|---|
| Start, End | Same | 3 |
| Prompt, with variables | **Prompt step** | 4 |
| Sub-Agent | **Agent** card with drop slots for instructions, skills and tools | 3-4 |
| Skill (run it, or load as knowledge) | **Skill**, same two uses | 4 |
| MCP tool | **MCP tool**. Entered by name, because a web page cannot see the servers at work | 4 |
| If/Else, Switch | **Decision**, one node with 2 to 10 branches | 5 |
| Ask User Question | **Ask user** | 5 |
| Sub-Agent Flow | **Sub-flow** | 5 |
| Group | **Group** | 5 |
| Codex Agent, Branch Session | Left out: specific to Codex and Claude Code | - |
| - | **Approval gate** with a visible strength | 5 |
| - | **Instruction** as an item you can drop and reuse | 4 |

## Features

| CC Workflow Studio | AgentLoom | Phase |
|---|---|---|
| Canvas, minimap, undo, focus mode | Same, plus full keyboard use and tidy layout | 3 |
| Properties panel | Inspector and large text editor | 4 |
| Save and load JSON | Autosave in the browser, plus a project file | 3 |
| Export to 8 agent tools | Copilot first. Claude Code and others later | 6, 11 |
| Copilot Chat export as `.github/prompts` | Skills and agents, because prompt files are being removed | 2 |
| Run button | **Not possible from a web page.** Replaced by a run guide, copyable commands and a walkthrough | 6, 9 |
| Edit with AI, through a running AI tool | **Copy and paste loop** that works with any AI chat, including Copilot at work | 8 |
| Read-only overview | **Overview** page you can share or print | 9 |
| Sample workflows, guided tour | Templates and a short tour | 7, 10 |
| Slack sharing | Left out. Share the project file instead | 9 |
| CLI and MCP server | Optional, for your own laptop | 11 |

## Where AgentLoom should be better

1. Nothing to install on the machine where the agents run
2. Current Copilot formats
3. Agents show what they contain, directly on the canvas
4. Approval gates that say how strong they are
5. Live files beside the canvas, linked both ways
6. A run guide generated with every export
7. Importing existing `.github` files
