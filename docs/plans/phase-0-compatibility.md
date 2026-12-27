# Phase 0: Compatibility test

**Goal:** prove that hand-written files work in Copilot at work, before building an app that generates them.

**Who:** you, at work. No code and nothing to install.

## Tasks

1. Confirm your organization allows bringing these files in.
2. Follow [`compat-test/CHECKLIST.md`](../../compat-test/CHECKLIST.md) in a scratch project.
3. Write the results in the checklist.
4. Answer Q1 to Q4 in [gaps and decisions](../01-gaps-and-decisions.md).

## What the result means

| Result | Next step |
|---|---|
| Everything passes | Approve Phase 1 |
| Agents not listed | Look for a policy block. If confirmed, stop the project or ask your administrator |
| Only the Local harness is available | Add a `local-legacy` target profile before Phase 2 |
| Skills fail, agents work | Continue, but write prompt text into agents instead |
| Test 9 fails | Make Guided the default run mode instead of One command |
| Subagents fail | Continue in Guided mode only. Drop One command and Coordinated |
| Planner can edit files | Strict gates cannot be trusted. Revisit the design before Phase 5 |

## Acceptance

- [ ] Every row in the checklist has a result
- [ ] Q1 to Q4 are answered
- [ ] The plan is updated for anything that failed
