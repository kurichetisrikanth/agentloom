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

- [ ] An instruction dropped on two agents is one shared item, not two copies
- [ ] Deleting an agent keeps its shared items in the library
- [ ] 50 mixed actions undo back to the start and redo to the same document
- [ ] Reloading the page restores the project, including positions
- [ ] Downloading a project and opening it gives the same document
- [ ] Dragging stays smooth with 100 nodes
- [ ] An agent can be added, attached to and connected using only the keyboard
- [ ] Playwright covers drop, attach, connect, quick add, undo and reload

## Demo

Build a three-agent chain, share one instruction between two agents, undo everything, redo, then reload.
