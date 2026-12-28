# Plan status

Only the project owner approves a phase. See [the overview](OVERVIEW.md) for what each phase delivers.

Statuses: Draft, Approved, In progress, In review, Done

| Phase | Plan | Depends on | Status |
|---|---|---|---|
| 0 | [Compatibility test](phase-0-compatibility.md) | 9 (deferred) | Draft |
| 1 | [Foundation and design](phase-1-foundation-design.md) | - | Done |
| 2 | [Model and compiler](phase-2-model-compiler.md) | 1 | Done |
| 3 | [Canvas](phase-3-canvas.md) | 2 | Done |
| 4 | [Nodes and editing](phase-4-nodes-editing.md) | 3 | Done |
| 5 | [Workflow logic](phase-5-workflow-logic.md) | 4 | Done |
| 6 | [Check, preview and export](phase-6-check-export.md) | 5 | Done |
| 7 | [Import, templates and library](phase-7-import-library.md) | 6 | Done |
| 8 | [Edit with AI](phase-8-edit-with-ai.md) | 6 | Done |
| 9 | [Walkthrough and overview](phase-9-walkthrough-overview.md) | 6 | Done |
| 10 | [Polish and release](phase-10-release.md) | 0, 7, 8, 9 | Draft |
| 11 | [Extensions](phase-11-extensions.md) (optional) | 10 | Draft |

## Approval log

| Date | Phase | Decision | Notes |
|---|---|---|---|
| 2026-12-27 | 0 | Deferred | Owner chose to run the work test after the app is built, before release |
| 2026-12-27 | 1 | Approved | Starts without Phase 0 results |
| 2026-12-27 | 1 | Accepted | Merged in pull request 3. Design: D + F mix |
| 2026-12-27 | 2 | Approved | |
| 2026-12-27 | 2 | Accepted | Merged in pull request 4. Both proposals accepted: expected wording and rule V21 |
| 2026-12-27 | 3 | Approved | |
| 2026-12-27 | 3 | Accepted | Merged in pull request 5 |
| 2026-12-27 | 4 | Approved | |
| 2026-12-27 | 4 | Accepted | Merged in pull request 6. Rule V22 accepted. The work test is still open |
| 2026-12-27 | 5 | Approved | Delivered as three pull requests |
| 2026-12-27 | 5 | Accepted | Merged in pull requests 7, 8 and 9. V23 and the wider V06 and V17 accepted. The work tests are still open |
| 2026-12-27 | 6 | Approved | |
| 2026-12-27 | 6 | Accepted | Merged in pull request 10. V24, the wider V02 and the project file in the export accepted. The work test is still open |
| 2026-12-27 | 7 | Approved | |
| 2026-12-27 | 7 | Accepted | Merged in pull request 11. Import into the open project, V25, the wider V09 and the four dropped fields accepted. The work test is still open |
| 2026-12-27 | 9 | Approved | Built before Phase 8 |
| 2026-12-27 | 8 | Approved | Built at the same time as Phase 9, on its own branch |
| 2026-12-28 | 9 | Accepted | Merged in pull request 12. "Maybe" in the permissions table, the whole overview as the image and long texts included at first accepted |
| 2026-12-28 | 8 | Accepted | Merged in pull request 13. The wider highlighting, the extra question for combined risks and flagged lines left out by default accepted. The work test is still open |
