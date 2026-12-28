---
name: triage-bug
description: Investigates a bug, then writes a fix plan, an issue or follow-up questions. Run by the user.
argument-hint: "[bug description]"
disable-model-invocation: true
---
Follow this workflow for the user's request. Start at step 1 and go only where a step sends you. Before each step, say its number and name. Do not change any files.

Start only these agents: **Investigator**. Never start a general-purpose agent. Do not give another agent one of these names either.

## Steps

### 1. Investigate

Start the **Investigator** agent as a subagent with this task: "Find the likely cause of the bug described by the user." Include the user's full description. Show its result.

If you cannot start it, say so and stop.

Then go to step 2.

### 2. Decision: Was the cause found?

- **Yes**, the result gives a cause with evidence: go to step 3.
- **Otherwise**: go to step 6.

Say which branch you chose, and why, in one sentence.

### 3. Ask the user: What would you like next?

Ask, then stop and wait for the answer. Do not choose for the user.

- **Fix plan**: go to step 4.
- **Issue text**: go to step 5.

### 4. Fix plan

Write the smallest fix as ordered steps, with the files to change and how to test it. Then finish.

### 5. Issue text

Write an issue with a title, steps to reproduce, expected and actual behaviour, and the cause. Then finish.

### 6. Questions

List at most three questions whose answers would help find the cause. Then finish.
