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

- [x] Every field in the data model that affects output can be edited
- [x] Editing a shared instruction updates every agent that uses it
- [x] Renaming an item never breaks a reference
- [x] The default ZIP contains only Markdown
- [ ] **Work test:** two connected agents and one prompt, built from an empty canvas, run in Copilot without editing a file

## Demo

Build a small real agent you need, export it, and use it at work.

## Result

| Acceptance | Checked by |
|---|---|
| Every field | `fields.test.ts` changes each text field and finds the new text in the exported files. Tools, scope, order, model and run mode have their own tests |
| Shared instruction | `fields.test.ts`, `editing.spec.ts` |
| Renaming | `fields.test.ts` renames an agent, instruction, skills and server, then checks the exported references |
| Only Markdown | `files.test.ts`, and `editing.spec.ts` unpacks the ZIP that the browser downloads |
| Work test | **Open.** Only the owner can run it. The same project, built from an empty canvas, exports without errors |

### Decisions made while building

- **Skill that exists at work:** the model had no way to say this, so a skill has a new optional field, `existing`. No file is written for it.
- **New MCP step or server:** it starts with placeholder names, which the run guide lists. An agent gets every tool of a server at first.
- **Secrets:** fields for MCP tools and servers refuse them. Other texts show a warning and block export, because refusing would lose long texts.
- **Empty task:** the exported sentences also work without one.

### For the owner to accept

**V22, warning.** An instruction, prompt or skill has no text. This rule was not in the plan.

### Known limits

- Coordinated mode cannot be chosen until Phase 5. Handoff buttons and `.mcp.json` can be set, but are not exported yet; the settings say so.
- Decisions, questions, gates, sub-flows and groups from a project file cannot be edited until Phase 5.
- Problems are listed in the export window. Badges on the canvas come in Phase 6.
