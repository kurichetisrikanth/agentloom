# Phase 3: Canvas

**Goal:** the core experience. Drag items in, attach them to agents, connect steps, and never lose work.

## Tasks

1. Read the current React Flow 13 documentation before writing code.
2. Create the store with actions for every change, undo and redo. One drag counts as one undo step.
3. Derive canvas nodes and lines from the project document.
4. Build Start, End, Agent, Instruction, Prompt and Skill on the canvas, with names only.
5. Add from the dock by drag, click and number key.
6. Attach by dropping on an agent. Accepting slots light up, others dim, and a refused drop says why.
7. Quick add: pull a line into empty space, or press `+` on a line.
8. Allow only valid connections.
9. Select, multi-select, copy, duplicate, delete, minimap, fit to view, tidy layout and focus mode.
10. Command menu, context bar and keyboard actions from [UI design](../05-ui-design.md).
11. Three zoom levels.
12. Autosave to IndexedDB, project list, and project file download and open.

## Not included

Full editing forms, decisions, gates, groups and sub-flows.

## Acceptance

- [x] An instruction dropped on two agents is one shared item, not two copies
- [x] Deleting an agent keeps its shared items in the library
- [x] 50 mixed actions undo back to the start and redo to the same document
- [x] Reloading the page restores the project, including positions
- [x] Downloading a project and opening it gives the same document
- [x] Dragging stays smooth with 100 nodes
- [x] An agent can be added, attached to and connected using only the keyboard
- [x] Playwright covers drop, attach, connect, quick add, undo and reload

## Demo

Build a three-agent chain, share one instruction between two agents, undo everything, redo, then reload.

## Result

| Acceptance | Checked by |
|---|---|
| Shared instruction, deleting an agent | `edit.test.ts`, `canvas.spec.ts` |
| 50 mixed actions | `project.test.ts`: 8 random sequences. Every step is compared on the way back, and the document is checked for validity after each action |
| Reload, download and open | `canvas.spec.ts` compares the whole document |
| 100 nodes | Dragging one of 100 nodes: 17 ms per frame, also for the slowest 5% (60 frames a second), on the owner's laptop |
| Keyboard only | `canvas.spec.ts` adds, renames, attaches, connects, moves and inserts |

### Decisions made while building

- **New line from a connected step:** it replaces the old line, because a step has one next step.
- **Pulling a line into empty space from a connected step:** the new step goes between the two.
- **Whole-project instruction attached to an agent:** it leaves the canvas and applies only to agents that use it. One with a file pattern keeps its pattern.
- **Two tabs with the same project:** saving pauses in the tab that is behind, and the user chooses. This was not in the plan, but one tab would otherwise overwrite the other.
- **Opening a file whose project is already saved:** the app asks whether to keep both or replace.

### Known limits

- MCP tools, decisions, questions, gates, sub-flows and groups from a project file are shown and can be moved or removed, but not added or edited. Lines from a decision all start at one point until Phase 5.
- The Tools tray only describes the tools. Switching them on comes in Phase 4.
- Dragging uses a mouse. On a touch screen, tap the dock, the `+` on a line or the bar beside a selection.
