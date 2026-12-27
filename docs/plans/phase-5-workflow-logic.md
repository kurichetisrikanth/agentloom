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

- [ ] Every agent after a Strict gate has `disable-model-invocation: true`
- [ ] An agent before a Strict gate with `edit`, `execute`, `agent` or an MCP tool blocks export
- [ ] A loop without a limit blocks export
- [ ] Every branch leads somewhere, or export is blocked
- [ ] The gate shows its strength on the canvas, and the run guide explains it
- [ ] Both fixtures match completely
- [ ] **Work test, One command:** `/triage-bug` takes the right branch in at least 4 of 5 runs. Record the result; it measures the model, not only our output
- [ ] **Work test, Guided:** plan, Strict gate, implement, review runs end to end, with one rejection
- [ ] **Work test, Coordinated:** the coordinator stops at an Ask gate in 5 of 5 runs

## Demo

Run both fixtures at work. Reject the plan once, then approve it.
