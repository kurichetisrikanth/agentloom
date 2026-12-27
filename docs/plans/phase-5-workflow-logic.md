# Phase 5: Workflow logic

**Goal:** real workflows with branches and human approval, honest about what Copilot enforces. This is the largest phase, so it is delivered as three pull requests.

## Part A: Branches

1. **Decision** node with 2 to 10 branches, each with a condition in plain language and an optional "otherwise".
2. **Ask user** node with a question and 2 to 4 choices.
3. Loops with a required attempt limit.
4. Validation rule V06.

## Part B: Approvals and run modes

5. **Approval gate** with title, checklist and strength. Drop it on a line to insert it.
6. Compile gates following the rules in [architecture](../03-architecture.md).
7. **Coordinated** mode with a generated coordinator agent. Ask gates only.
8. A run mode chooser explaining the trade-off. Adding a Strict gate to a One command or Coordinated workflow offers to switch to Guided.
9. Optional experimental handoff buttons.
10. Complete run guide, built from the same workflow plan.
11. Validation rules V07, V09, V14, V16 and V18.

## Part C: Organizing large workflows

12. **Sub-flow** that opens in place. One level deep.
13. **Group** that can be collapsed. It has no effect on output.
14. Validation rule V17.

## Not included

Parallel branches and hooks.

## Acceptance

- [x] Every agent after a Strict gate has `disable-model-invocation: true`
- [x] An agent before a Strict gate with `edit`, `execute`, `agent` or an MCP tool blocks export
- [x] A loop without a limit blocks export
- [x] Every branch leads somewhere, or export is blocked
- [x] The gate shows its strength on the canvas, and the run guide explains it
- [x] Both fixtures match completely
- [ ] **Work test, One command:** `/triage-bug` takes the right branch in at least 4 of 5 runs. Record the result; it measures the model, not only our output
- [ ] **Work test, Guided:** plan, Strict gate, implement, review runs end to end, with one rejection
- [ ] **Work test, Coordinated:** the coordinator stops at an Ask gate in 5 of 5 runs

## Demo

Run both fixtures at work. Reject the plan once, then approve it.

## Result

| Acceptance | Checked by |
|---|---|
| Agents after a Strict gate | `compile.test.ts`: every agent after the gate, and no other |
| Agents before a Strict gate | `validate.test.ts`: V09 for each of `edit`, `execute`, `agent` and MCP |
| Loops and branches | `validate.test.ts`: V06. The canvas also sets a limit when a line closes a loop |
| Gate strength | `logic.spec.ts` on the canvas, `compile.test.ts` in the run guide |
| Both fixtures | `compile.test.ts`, byte for byte. No expected file was changed |
| Groups and sub-flows | `parts.test.ts`, `parts.spec.ts`. Grouping changes no exported byte. A Guided workflow exports the same files with and without a sub-flow |
| Three work tests | **Open.** Only the owner can run them |

### Decisions made while building

- **Branch without a target:** the line's `to` is optional in the model, so an unfinished branch can be saved. It blocks export.
- **Loops:** connecting back to an earlier step adds a limit of 3 attempts. Steps can also be placed on the line that goes back.
- **Sub-flow in the export:** steps 3.1, 3.2 and so on. In Guided mode the steps are joined to the rest.
- **Sub-flow in the library:** it can be used several times and is changed in one place. Copying it to another project brings it along.
- **Strict gate:** choosing Strict in a sub-flow explains why it is not possible there.

### Accepted by the owner on 27 December 2026

1. **V23, error.** A decision needs 2 to 10 branches and a question 2 to 4 choices, with different names and at most one "otherwise". This rule was not in the plan.
2. **V06 and V17 cover more than planned.** V06 also reports steps that cannot be reached or lead nowhere. V17 also reports a sub-flow without steps.

### Known limits

- In a Guided workflow, a sub-flow with an agent can be used only once, because each step needs its own agent.
- A step joins an existing group by selecting both and pressing Group. Dragging it into the frame does not add it.
- MCP server settings are not exported yet. Problems are listed only in the export window until Phase 6.
