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

- [ ] Export, import and export again gives identical files when nothing changed
- [ ] A role edited at work survives the round trip
- [ ] Broken files give a clear message and never crash or lose the open project
- [ ] Imported text is only displayed, never executed
- [ ] Every template exports without errors, and at least two have been run at work

## Demo

Import a real `.github` folder, change one agent on the canvas, export, and compare.
