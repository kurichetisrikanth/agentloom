# Prompts for Claude Code

Before starting: create an empty private GitHub repository, open it in Claude Code, and copy everything from this kit into it, including the hidden `.claude` folder.

## 1. Commit the plans

```
Read CLAUDE.md, then every file in docs/. Do not write application code.

1. Create the branch plan/v1.
2. Commit the base documents first, then each file in docs/plans/ as its own commit, in phase order.
3. Open a pull request titled "Plan v1".
4. List anything contradictory, missing or risky you found in the plans, most important first. Do not change the plans yet.

Then stop and wait for my review.
```

**If you already committed the earlier version of this kit**, copy the new files over it and use this instead:

```
The plan kit was replaced with a new version. Read CLAUDE.md and docs/plans/OVERVIEW.md. Delete any docs/plans/phase-*.md file that OVERVIEW.md does not link to. Keep any answers I already wrote in docs/01-gaps-and-decisions.md. Commit each phase plan separately on the branch plan/v2, open a pull request, and stop. Do not write application code.
```

## 2. Update the plans after your review

```
Here are my review comments and answers to the questions in docs/01-gaps-and-decisions.md:

<paste your comments>

Update every affected document so they agree with each other. Commit to the open plan branch, summarize what changed, and stop.
```

## 3. Run a phase

Merge the plan pull request first. This needs a GitHub remote; Phase 0 must also be Done before Phase 1. Then, for each phase:

```
/run-phase 1

I approve Phase 1.
```

## 4. Review a phase

Follow the demo steps in the pull request yourself. Then either:

```
Phase 1 is accepted. Merge it and mark it Done. Do not start Phase 2.
```

or:

```
Changes needed in Phase 1:
- <what you saw and what you expected>
```

## 5. When Copilot output does not work at work

```
At work, using VS Code <version>, I exported <what> and expected <what>. Instead: <what happened>.

Check the current official docs listed in docs/04-copilot-target-spec.md. Update the spec first, then the compiler, then the fixtures. Explain the difference before changing any expected file.
```
