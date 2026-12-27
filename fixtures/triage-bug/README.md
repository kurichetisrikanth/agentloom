# Fixture: triage-bug

Hand-written example of a **One command** workflow. The user types `/triage-bug` and follows along in one chat.

```
Start > Investigator > [Decision: cause found?]
                          yes > [Ask user: what next?] > Fix plan > End
                                                       > Issue text > End
                          otherwise > Questions > End
```

"Fix plan", "Issue text" and "Questions" are Prompt steps.

`project.json` is the project these files come from. The run guide in `expected/` was added in the plan review. Branches are completed in Phase 5.
