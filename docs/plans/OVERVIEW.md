# Plan overview

A web app for designing agents and workflows on a canvas, written from scratch, that exports to VS Code Copilot. Each phase has its own file, ends in something you can try, and waits for your approval.

## Milestones

| Milestone | After | You can |
|---|---|---|
| **First real use** | Phase 4 | Design agents and use them at work |
| **v1** | Phase 6 | Build and export complete workflows with decisions and approvals |
| **Proven at work** | Phase 0, run after Phase 9 | Be confident that exported files work at your workplace |
| **1.0** | Phase 10 | Use a polished tool with import, templates, AI editing and overview |

## Phases

| # | Phase | What you get |
|---|---|---|
| 0 | [Compatibility test](phase-0-compatibility.md) | Answers from your work machine. No code. Deferred until after Phase 9 |
| 1 | [Foundation and design](phase-1-foundation-design.md) | Three visual directions to choose from, then the app shell |
| 2 | [Model and compiler](phase-2-model-compiler.md) | Correct Copilot files, proven by tests |
| 3 | [Canvas](phase-3-canvas.md) | Drag, drop, attach, connect, undo, autosave |
| 4 | [Nodes and editing](phase-4-nodes-editing.md) | Write everything in the app and download it |
| 5 | [Workflow logic](phase-5-workflow-logic.md) | Decisions, questions, approvals, sub-flows, three run modes |
| 6 | [Check, preview and export](phase-6-check-export.md) | Live files, mistake checking, safe export, run guide |
| 7 | [Import, templates and library](phase-7-import-library.md) | Bring files back from work, start from examples |
| 8 | [Edit with AI](phase-8-edit-with-ai.md) | Describe a change, review it, apply it. No API key |
| 9 | [Walkthrough and overview](phase-9-walkthrough-overview.md) | Watch the flow, share a readable overview |
| 10 | [Polish and release](phase-10-release.md) | Speed, accessibility, offline, hosting |
| 11 | [Extensions](phase-11-extensions.md) | Optional: Claude Code export and connection |

## Why this order

- The compiler comes before the canvas, because an attractive canvas with wrong output is useless.
- Real use at work starts at Phase 4, so feedback arrives before the harder logic is built.
- AI editing waits until checking exists, because AI changes must pass the same checks.
