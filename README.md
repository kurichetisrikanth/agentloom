# AgentLoom (working title)

A visual workflow designer for GitHub Copilot, as a web app. Design on a canvas, export the files, and run them at work with nothing to install there.

**Status:** see the [plan status](docs/plans/STATUS.md). Run `npm install && npm run dev` for the app, or `npm run compile -- fixtures/triage-bug/project.json <empty folder>` to generate files.

## Start here

1. Read [gaps and decisions](docs/01-gaps-and-decisions.md) and answer the open questions.
2. Read the [plan overview](docs/plans/OVERVIEW.md), then approve phases in the [plan status](docs/plans/STATUS.md).
3. Use the prompts in [`docs/START-PROMPTS.md`](docs/START-PROMPTS.md) with Claude Code.
4. Before release, run the compatibility test in [`compat-test/`](compat-test/CHECKLIST.md) at work. It tells you whether your organization's settings allow the exported files.

## Documents

| File | What it holds |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | Standing instructions for Claude Code |
| [`docs/00-requirements.md`](docs/00-requirements.md) | What the app must do |
| [`docs/01-gaps-and-decisions.md`](docs/01-gaps-and-decisions.md) | Gaps found, decisions made, questions for you |
| [`docs/02-tech-stack.md`](docs/02-tech-stack.md) | Libraries, versions and reasons |
| [`docs/03-architecture.md`](docs/03-architecture.md) | Data model, compiler, folder layout |
| [`docs/04-copilot-target-spec.md`](docs/04-copilot-target-spec.md) | Exact Copilot file formats to generate |
| [`docs/05-ui-design.md`](docs/05-ui-design.md) | Canvas, look and interactions |
| [`docs/06-features.md`](docs/06-features.md) | Features, and the phase that delivers each |
| [`docs/plans/`](docs/plans/OVERVIEW.md) | One plan per phase |
| [`src/`](src/) | The app |
| [`fixtures/`](fixtures/) | Two hand-written examples of the expected output |
