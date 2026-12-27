# AgentLoom (working title)

A visual workflow studio for GitHub Copilot, as a separate web app. Similar in purpose to CC Workflow Studio, written from scratch. Design on a canvas, export the files, and run them at work with nothing to install there.

**Status:** planning. No application code yet.

## Start here

1. Run the compatibility test in [`compat-test/`](compat-test/CHECKLIST.md) at work. It takes no code and tells you whether the idea works under your organization's settings.
2. Read [gaps and decisions](docs/01-gaps-and-decisions.md) and answer the open questions.
3. Read the [plan overview](docs/plans/OVERVIEW.md), then approve phases in the [plan status](docs/plans/STATUS.md).
4. Use the prompts in [`docs/START-PROMPTS.md`](docs/START-PROMPTS.md) with Claude Code.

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
| [`docs/06-reference-studio.md`](docs/06-reference-studio.md) | Comparison with CC Workflow Studio |
| [`docs/plans/`](docs/plans/OVERVIEW.md) | One plan per phase |
| [`fixtures/`](fixtures/) | Two hand-written examples of the expected output |
