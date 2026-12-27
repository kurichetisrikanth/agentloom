# AgentLoom: instructions for Claude Code

AgentLoom (working title) is a browser app for designing GitHub Copilot agents and workflows on a drag-and-drop canvas. It exports files the user copies into a project at work and runs in VS Code Copilot. The user can install nothing at work.

## Read first

1. `docs/plans/STATUS.md`: which phase is approved
2. `docs/plans/phase-N-*.md`: the phase you are working on
3. `docs/04-copilot-target-spec.md`: before touching anything that generates or parses Copilot files
4. `docs/03-architecture.md` and `docs/05-ui-design.md` as needed

## Written from scratch

- Do not open, copy or translate source code, text, icons or templates from other workflow tools. Use `docs/06-features.md` as the feature reference.
- Never mention other workflow tools by name in the app, code, docs, commits or pull requests.

## Approval gate

- Work only on a phase whose row in `STATUS.md` says **Approved**. Only the user approves. Never write "Approved" yourself unless the user has just said so in chat for that phase.
- When a phase is finished, open a PR, set the row to **In review**, post the demo steps, and stop. Do not start the next phase.
- If the plan turns out to be wrong, stop and propose a change to the plan file. Do not quietly build something else.

## Git

- One branch per phase: `phase-N-short-name`. Never commit straight to `main`.
- Small conventional commits: `feat(canvas): drop palette item onto agent`.
- Merge only after the user approves the PR.

## Commands (available after Phase 1)

- `npm run dev`, `npm run build`
- `npm run check`: Biome + TypeScript
- `npm test`: Vitest
- `npm run e2e`: Playwright. `E2E_PORT=4183` uses another port, for a second copy of the project
- `npm run compile -- <project.json> <empty folder>`: write a project's files to a folder

Run `check`, `test` and `build` before every PR. Do not say something works unless you ran it.

## Architecture rules

- `src/core/` is pure TypeScript: no React, DOM, storage or network imports. It holds the model, compiler, validator and importer.
- The project document (`Project` in `src/core/model`) is the only source of truth. React Flow nodes and edges are derived from it.
- Attachments (instructions, skills, tools) are stored on the agent, not as edges. Flow edges are stored in `project.flows`.
- Every document change goes through a store action, so undo and autosave always work.
- The compiler is deterministic: same project in, byte-identical files out. No timestamps or random IDs in output.
- Everything Copilot-specific lives in `src/core/targets/<profile>/`. Never hard-code a Copilot path or field name elsewhere.
- Validate with Zod at every boundary: load, import, paste.
- No backend, accounts, analytics or runtime calls to third parties. Bundle the fonts.

## Copilot output rules

- Default export contains Markdown only. JSON files (`.mcp.json`) are an opt-in extra.
- Never generate `.prompt.md`. A Prompt becomes a skill with `disable-model-invocation: true`.
- Never put a Markdown file that is not an agent in `.github/agents/`. VS Code treats every `.md` there as an agent.
- Never overwrite an existing `copilot-instructions.md`. Export a marked block in `MERGE-copilot-instructions.md` at the ZIP root.
- Do not emit `model-policy`, `agents`, `handoffs` or `argument-hint` in agent files. `argument-hint` is valid in skills only.
- A Strict gate is allowed only in a Guided workflow. Agents before it have no `edit`, `execute`, `agent` or MCP tools.
- Never emit a secret. Use `${NAME}` references only.
- Copilot formats change often. If the spec doc and the official docs disagree, tell the user and update the spec doc first.

## Library notes

- React Flow is version 13. Your training data may describe 12 or older. Check https://reactflow.dev/llms-full.txt before using its API.
- Tailwind 4 is configured in CSS, not in `tailwind.config.js`.
- Check current docs for Vite 8, TypeScript 7, Motion 15 and Zod 4 when an API is not behaving as you expect. Do not downgrade to fix an error without asking.
- Ask before adding a dependency that is not in `docs/02-tech-stack.md`.

## Quality bar

- Compiler and validator changes need tests. Expected output lives in `fixtures/*/expected/`. Never edit an expected file just to make a test pass; explain the difference first.
- Every canvas action also works by keyboard or through a menu.
- Follow the chosen tokens in `docs/05-ui-design.md`. Do not fall back to default shadcn styling.
- For UI work, take Playwright screenshots in dark and light themes and look at them before calling it done.
