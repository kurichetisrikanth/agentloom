# Phase 4: Nodes and editing

**Goal:** write everything inside the app and download it. This is the first version you can use at work.

## Tasks

1. **Agent:** name, file name, description, role, boundaries, output format, model. **Agent step:** title, task, message to send, expected result, closing text. **Workflow:** name, description, argument hint, opening text.
2. **Tools:** switches with plain explanations. Mark `edit` and `execute` as higher risk. New agents start with `read` and `search`.
3. **Instruction:** text and scope (these agents only, whole repository, or matching files), with an explanation of each.
4. **Prompt:** text with `{{variables}}`, used as a workflow step or saved as a `/name` command.
5. **Skill:** write one or reference one that exists at work. As a step it runs; on an agent it is available as knowledge.
6. **MCP tool:** server name, tool name, and what to do with it. Referencing a server that exists at work is the default. Values that look like secrets are refused.
7. Large text editor showing size, variables, and where the text is used.
8. Name rules checked while typing.
9. Project settings: allowed models, run mode, handoff style and JSON extras.
10. Basic **Download ZIP**.

**Until Phase 7 there is no import.** Make changes in the app and export again. Edits made directly at work are lost on the next export. The download screen says so.

## Not included

Live preview, full checking, decisions and gates.

## Acceptance

- [ ] Every field in the data model that affects output can be edited
- [ ] Editing a shared instruction updates every agent that uses it
- [ ] Renaming an item never breaks a reference
- [ ] The default ZIP contains only Markdown
- [ ] **Work test:** two connected agents and one prompt, built from an empty canvas, run in Copilot without editing a file

## Demo

Build a small real agent you need, export it, and use it at work.
