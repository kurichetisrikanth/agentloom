# Phase 7: Import, templates and library

**Goal:** edits made at work can come back, and new projects do not start empty.

## Tasks

1. Import a ZIP, a folder or pasted Markdown.
2. Parse agents, skills, instructions and `.mcp.json`. Keep unknown fields and write them back on export.
3. Convert old `.prompt.md` files to Prompt items, and list what was lost (agent, model and tool choices).
4. Use `agentloom.project.json` when present. If the Markdown was edited afterwards, show the differences and let the user choose.
5. Import report: found, converted, not understood.
6. Personal library shared between projects.
7. Original templates, each with a short explanation: plan, implement and review; bug triage; code review; test writer; documentation writer.

## Acceptance

- [x] Export, import and export again gives identical files when nothing changed
- [x] A role edited at work survives the round trip
- [x] Broken files give a clear message and never crash or lose the open project
- [x] Imported text is only displayed, never executed
- [ ] Every template exports without errors (done), and at least two have been run at work (**work test**, open)

## Demo

Import a real `.github` folder, change one agent on the canvas, export, and compare.

## Result

| Acceptance | Checked by |
|---|---|
| Identical files | `import.test.ts`: six projects, with the project file and from Markdown alone. Without the project file the run guide differs, because it describes the workflow |
| Edited role survives | `import.test.ts` for 14 kinds of edit, `import.spec.ts` in the browser |
| Broken files | `import.test.ts` for 8 kinds of damage, `import.spec.ts` for a broken ZIP and a file that is not text |
| Only displayed | `import.spec.ts` imports a script and an image with code, and checks that neither ran |
| Templates | `templates.test.ts`: no errors, warnings or hints. **Open:** running two of them at work |

No expected file in `fixtures/` was changed.

### Accepted by the owner on 27 December 2026

1. **Import into the open project.** This was not in the plan. A normal export has no project file, so without this an edit made at work would come back without its workflow.
2. **V25, warning.** A One command or Coordinated workflow starts an agent whose imported file says that only the user can start it.
3. **V09 covers more.** Before a Strict gate, imported tools the app does not know are an error too, because it cannot tell what they do.
4. **Four fields are dropped, not kept.** `agents`, `handoffs`, `argument-hint` and `model-policy` in agent files, because `CLAUDE.md` forbids writing them. The report shows their values.

### Decisions made while building

- **Workflow:** Markdown does not hold the lines between steps. Without the project file, a workflow skill becomes a command with the steps as text, and agents go to the library.
- **Tools:** a name such as `search/codebase` is kept, not widened to `search`. An agent without a tool list can use everything, and stays that way until you change it.
- **Secrets:** a value in `.mcp.json` that looks like a secret is replaced by `${NAME}` before anything is saved.
- **Old places:** a prompt file, a chat mode or a file in a subfolder gets a new path. The report says which old file to delete.
- **My library:** saving an item with the same name replaces the old one, with Undo.

### Added later

- **AI software development life cycle**, a sixth template requested by the owner on 27 December 2026. Guided, with ten agents from requirements to operations, two Strict approvals and one Ask approval, and at most three returns to the developer from the tests and from the reviews. It has not been run at work yet.

### Known limits

- The first export of files that were not written by AgentLoom changes their form, not their meaning: tools as a list with one per line, and a `# Role` heading if the text has none. An agent with skills also gets a list of them in its text.
- Text the workflow writes, such as "When you finish", cannot be brought back. The report shows those lines.
- An item deleted at work is listed, but not deleted in the project.
- Extra files of a skill, such as scripts, stay at work. They are not imported or exported.
- `.vscode/mcp.json` is not read, because it has another format.
- Outside Chrome and Edge, choosing a large project folder can be slow. Choose its `.github` folder.
- My library is kept in this browser only.
