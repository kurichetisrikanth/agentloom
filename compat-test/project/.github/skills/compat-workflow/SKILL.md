---
name: compat-workflow
description: Compatibility test workflow. Use only when the user runs it by name.
disable-model-invocation: true
---
Start the first reply with `[workflow loaded]`. Follow the steps in order and do not change any files.

1. Start the **Compat Planner** agent as a subagent with the task: "Plan a file that contains one greeting." Show its reply exactly as returned. If you cannot start it, say so and stop.
2. Ask the user: "A or B?" Then stop and wait for the answer.
3. If the answer is A, reply only `branch A`. If the answer is B, reply only `branch B`.
