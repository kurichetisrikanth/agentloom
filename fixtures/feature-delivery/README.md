# Fixture: feature-delivery

Hand-written example of what AgentLoom should export for this canvas:

```
Start > Planner > [Strict gate: Approve plan] > Implementer > Reviewer > End
            ^                |
            +--- rejected ---+  (at most 3 attempts)
```

- Mode: Guided, manual handoffs, no model set
- "Coding standards" is attached to both Implementer and Reviewer, so its text appears in both files
- "TypeScript tests" is a file-pattern instruction
- "Feature request" is a Prompt, so it becomes a manual skill

`project.json` is the project these files come from. The files in `expected/` are the agreed target, so change them only with the owner's approval.
