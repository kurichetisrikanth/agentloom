# Phase 2: Model and compiler

**Goal:** turn a project document into correct Copilot files, proven by tests. No UI.

## Tasks

1. Reread the official pages listed in the [target spec](../04-copilot-target-spec.md). Update the spec and its date if anything changed.
2. Define Zod schemas and types for the whole project document, including `schemaVersion`, every flow node type, and the fields the fixtures need (workflow description, step title, message to send, expected result, closing text).
3. Build the `copilot-harness` target: paths, agents, skills, prompts as skills, file-pattern instructions, and `MERGE-copilot-instructions.md` for repository-wide text. Never write to `copilot-instructions.md` itself.
4. Write attached instructions and prompts into each agent that uses them, in order.
5. Compile a straight-line workflow in **One command** and **Guided** modes. Decisions, questions, gates, sub-flows and Coordinated mode come in Phase 5.
6. Generate a basic run guide.
7. Add validation rules V01 to V05, V08, V19 and V20.
8. Write `project.json` for both fixtures. Match the expected files for the features included here, and list any remaining differences. If expected wording cannot come from a model field or a fixed template, propose a change to the owner; do not hard-code it.
9. Add a small command that compiles a project file to a folder.

## Acceptance

- [ ] Compiling twice gives byte-identical output
- [ ] Text containing quotes, colons, `---`, emoji and Telugu survives a write and re-parse
- [ ] Each included validation rule has a passing and a failing test
- [ ] No file other than an agent is ever written to `.github/agents/`
- [ ] `src/core` has no React or browser imports

## Demo

Compile a fixture, take the result to work, and confirm that Copilot lists the agents and skills.

## Result

### Differences that remain until Phase 5

The full fixtures contain a gate and branches, so their workflows are left out for now. With those steps removed, the tests show that everything else matches.

| Fixture | Missing until Phase 5 |
|---|---|
| feature-delivery | Task and ending in each agent, `disable-model-invocation` after the gate, the approval section and the steps in the run guide |
| triage-bug | `triage-bug/SKILL.md` and the steps in the run guide |

### Wording proposed to the owner

These expected phrases cannot come from a model field or a fixed template. The `expected/` files have not been changed.

| File | Expected now | Compiler writes |
|---|---|---|
| triage-bug `SKILL.md` | Follow this workflow for the bug the user described. | Follow this workflow for the user's request. |
| feature-delivery run guide | `/feature-request` followed by your idea | `/feature-request` followed by the rough idea |
| feature-delivery run guide, last row | Implementer says there is no plan: Use the same chat, or paste the plan into your message | An agent says earlier work is missing: Use the same chat, or paste the earlier result into your message |

### Rule proposed to the owner

**V21, warning:** a variable uses a name Copilot fills in itself, such as `{{cwd}}`. Found while rereading the official docs.
