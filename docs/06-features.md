# Features

What AgentLoom includes and what it leaves out.

## Original work

- Write all code, text, icons, templates and visual design for this project. Do not open, copy or translate source code or assets from other workflow tools.
- Nodes, a palette and a properties panel are common to this kind of tool. Design our own version of each.

## Nodes

| Node | Notes |
|---|---|
| **Start**, **End** | |
| **Agent** | A card with drop slots for instructions, skills and tools |
| **Prompt step** | Supports variables |
| **Skill** | Run it, or load it as knowledge |
| **MCP tool** | Entered by name, because a web page cannot see the servers at work |
| **Instruction** | An item you can drop and reuse |
| **Decision** | One node with 2 to 10 branches |
| **Ask user** | |
| **Approval gate** | Shows its strength |
| **Sub-flow** | |
| **Group** | |

## Features

| Feature | Notes |
|---|---|
| Canvas | Minimap, undo, focus mode, full keyboard use and tidy layout |
| Saving | Autosave in the browser, plus a project file |
| Editing | Inspector and large text editor |
| Copilot output | Skills and agents, because prompt files are being removed |
| Export | For Copilot |
| Running | A web page cannot run Copilot, so: a run guide, copyable commands and a walkthrough |
| Edit with AI | Copy and paste loop that works with any AI chat, including Copilot at work |
| Overview | A page you can share or print |
| Import | ZIP, folder or pasted text, with a report first |
| Personal library | Items saved for every project in this browser |
| Templates | |

## Not built

- A first-run tour and in-app help
- Offline use after the first load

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
