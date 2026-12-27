# Phase 9: Walkthrough and overview

**Goal:** understand a workflow before running it, and explain it to someone else.

## Tasks

1. **Walkthrough:** play the path step by step, pausing at decisions, questions and gates so the user can choose. Always labelled as a preview; no agent runs.
2. During the walkthrough, show which agent is active, which tools it has, and the message to send.
3. Show paths that were never visited.
4. **Overview:** a read-only page with the diagram, a plain-language summary, agents and their permissions, and approval points.
5. A permissions table: which agent can read, change files, run commands or reach outside.
6. Export the overview as one HTML file, as an image, or through print to PDF.
7. The overview works on a phone.

## Acceptance

- [x] The walkthrough follows the same workflow plan as the compiler
- [x] Every branch can be reached in the walkthrough
- [x] The overview file opens without the app or a network connection
- [x] It contains no secrets, and the user can leave out instruction text
- [x] It is readable at 380 px wide

## Demo

Walk through the workflow and reject at the gate once. Then open the exported overview on a phone.

## Result

| Acceptance | Checked by |
|---|---|
| Same plan as the compiler | `walk.ts` follows the result of `planWorkflow`, which the files are written from |
| Every branch can be reached | `walk.test.ts`: both fixtures, two with a sub-flow, and all templates |
| Opens without app or network | `overview.spec.ts` opens the saved file offline, without JavaScript. It asks for nothing else |
| No secrets, texts can be left out | `overview.test.ts` and `overview.spec.ts` |
| Readable at 380 px | `overview.spec.ts` for the saved file and the app, and screenshots in both themes |

No expected file in `fixtures/` was changed.

### For the owner to accept

1. **"Maybe" in the permissions table.** The app cannot tell what an MCP tool or an unknown tool does, so it never says "No" for an agent that has one. In a One command workflow, "Your Copilot chat" is a row of its own, because it has the tools of your chat.
2. **The image is the whole overview**, not only the diagram.
3. **Long texts are included at first.** One switch leaves out roles, tasks, instructions, prompts and skills. Names, descriptions, conditions and checklists stay.

### Known limits

- Secrets are found with the same patterns as rule V05. A secret without a known form is not found, and internal names are not hidden.
- The walkthrough counts a limit over the whole walk. At work the model counts, and nothing enforces it.
- The diagram estimates text widths, so a long title may be shortened earlier than on the canvas.
- On paper, the diagram of a very long workflow is small. The steps are listed below it.
- Print and image were tested in Chromium only. If a browser refuses to make the image, the app suggests the other ways.
