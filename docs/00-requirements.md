# Requirements

## Problem

At work, the only AI tool available is VS Code Copilot, with a limited set of models and no permission to install anything. Creating every agent, prompt and instruction through the chat window is slow, and it is hard to see how the pieces connect.

CC Workflow Studio solves a similar problem, but it is a VS Code extension, so it cannot be installed at work.

## Solution

A separate web app with a similar visual workflow experience, written from scratch. It exports files for a work project, plus a guide saying what to run in Copilot chat.

See [the feature comparison](06-reference-studio.md) for what is matched, changed and left out.

## Must have (v1, Phases 1 to 6)

| ID | Requirement |
|---|---|
| R1 | Drag agents, instructions, prompts, skills, tools and MCP tools from a palette onto a canvas |
| R2 | Drop an item on an agent to attach it |
| R3 | Write the text of every instruction, prompt and skill inside the app |
| R4 | Connect steps into a workflow |
| R5 | Decisions, questions to the user, retries with a limit, groups and sub-flows |
| R6 | Drag in an approval gate wherever a human must approve |
| R7 | Three ways to run a workflow: One command, Guided, Coordinated |
| R8 | Preview generated files live, linked to the canvas in both directions |
| R9 | Export Markdown files in the folder structure Copilot expects |
| R10 | Generate a run guide: where files go, what to select, what to type, and in what order |
| R11 | Warn about mistakes before export |
| R12 | Need nothing installed on the work machine |
| R13 | Distinctive, modern look in dark and light themes |
| R14 | Autosave, undo and redo |
| R15 | Reuse one instruction or skill in several agents |
| R16 | Keep Copilot formats in a replaceable module |
| R17 | Never store or export secrets |
| R18 | Never replace an existing file without asking. The app cannot control unzipping, so a ZIP never contains `copilot-instructions.md`, and the run guide says to extract to an empty folder and compare first |

## Version 1.0 (Phases 7 to 10)

| ID | Requirement |
|---|---|
| R19 | Import existing `.github` customizations |
| R20 | Templates and a personal library |
| R21 | Edit a workflow with AI, without an API key |
| R22 | Animated walkthrough and a shareable overview |
| R23 | Fast, accessible, and usable offline |

## Optional (Phase 11)

Claude Code export, a local connection so Claude Code can edit the canvas, and an API key option for AI editing.

## Not planned

- Running agents inside the app
- Editing on a phone (viewing the overview works)
- Accounts, cloud sync or real-time collaboration
- Parallel branches, generated hooks

## Done means (v1)

Starting from an empty canvas, the user builds a three-agent workflow with one decision and one approval gate, exports it, places it in a work project, follows the run guide, and completes the workflow in Copilot without editing any generated file.
