---
name: run-phase
description: Implement one approved phase of the AgentLoom plan, from branch to pull request, then stop for review.
argument-hint: "[phase number]"
disable-model-invocation: true
---

Implement phase $ARGUMENTS.

1. Read `docs/plans/STATUS.md`. If the phase is not Approved, and the user did not approve it in this message, stop and ask. If they did approve it, record it in `STATUS.md`.
2. Check that the phases it depends on are Done. If not, stop and say which.
3. Read the phase plan and the documents it links to.
4. Post a short task list, plus any question that would change what you build. If there are none, continue.
5. Create the branch `phase-N-short-name`.
6. Work task by task with small commits. For compiler and validator work, write the test first.
7. Run `npm run check`, `npm test`, `npm run build`, and the browser tests if the UI changed. Look at the screenshots.
8. Go through the acceptance list one item at a time and check each by running it. Report any that fail.
9. Update documents that no longer match the code.
10. Set the phase to In review, push, and open a pull request with: what changed, acceptance results, demo steps, screenshots, and known limits.
11. Stop. Do not start the next phase.
