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
