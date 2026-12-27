# Features

What AgentLoom includes, what it leaves out, and the phase that delivers each part.

## Original work

- Write all code, text, icons, templates and visual design for this project. Do not open, copy or translate source code or assets from other workflow tools.
- Nodes, a palette and a properties panel are common to this kind of tool. Design our own version of each.

## Nodes

| Node | Notes | Phase |
|---|---|---|
| **Start**, **End** | | 3 |
| **Agent** | A card with drop slots for instructions, skills and tools | 3-4 |
| **Prompt step** | Supports variables | 4 |
| **Skill** | Run it, or load it as knowledge | 4 |
| **MCP tool** | Entered by name, because a web page cannot see the servers at work | 4 |
| **Instruction** | An item you can drop and reuse | 4 |
| **Decision** | One node with 2 to 10 branches | 5 |
| **Ask user** | | 5 |
| **Approval gate** | Shows its strength | 5 |
| **Sub-flow** | | 5 |
| **Group** | | 5 |

## Features

| Feature | Notes | Phase |
|---|---|---|
| Canvas | Minimap, undo, focus mode, full keyboard use and tidy layout | 3 |
| Saving | Autosave in the browser, plus a project file | 3 |
| Editing | Inspector and large text editor | 4 |
| Copilot output | Skills and agents, because prompt files are being removed | 2 |
| Export | Copilot first. Claude Code and others later | 6, 11 |
| Running | A web page cannot run Copilot, so: a run guide, copyable commands and a walkthrough | 6, 9 |
| Edit with AI | Copy and paste loop that works with any AI chat, including Copilot at work | 8 |
| Overview | A page you can share or print | 9 |
| Import | ZIP, folder or pasted text, with a report first | 7 |
| Personal library | Items saved for every project in this browser | 7 |
| Templates and a short tour | | 7, 10 |
| Command line and MCP server | Optional, for your own laptop | 11 |

## Left out

- Nodes specific to Codex or Claude Code
- Sharing to chat services. Share the project file instead

## What matters most

1. Nothing to install on the machine where the agents run
2. Current Copilot formats
3. Agents show what they contain, directly on the canvas
4. Approval gates that say how strong they are
5. Live files beside the canvas, linked both ways
6. A run guide generated with every export
7. Importing existing `.github` files
