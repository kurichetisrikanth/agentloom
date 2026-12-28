# AgentLoom

A visual workflow designer for GitHub Copilot, as a web app. Design agents and workflows on a canvas, export the files, and run them in VS Code Copilot at work, with nothing to install there.

## Run it

Needs Node 24, version 24.15 or newer.

```
npm install
npm run dev
```

Your projects are saved in the browser. There is no server and no account.

## Use the files at work

1. In the app, export the workflow as a ZIP.
2. At work, extract it into an empty folder, then copy the files into the root of your project.
3. Follow `AGENT-RUN-GUIDE.md` from the ZIP.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app for daily use |
| `npm run build`, `npm run preview` | Builds the static site in `dist/`, and opens it |
| `npm run check` | Checks code style and types |
| `npm test` | Unit tests |
| `npm run e2e` | Browser tests |

## Documents

| File | What it holds |
|---|---|
| [`docs/02-tech-stack.md`](docs/02-tech-stack.md) | Libraries, versions and reasons |
| [`docs/03-architecture.md`](docs/03-architecture.md) | Data model, compiler, folder layout |
| [`docs/04-copilot-target-spec.md`](docs/04-copilot-target-spec.md) | Exact Copilot file formats |
| [`docs/05-ui-design.md`](docs/05-ui-design.md) | Canvas, look and interactions |
| [`docs/06-features.md`](docs/06-features.md) | What the app includes and leaves out |
| [`CLAUDE.md`](CLAUDE.md) | Standing instructions for Claude Code |
| [`fixtures/`](fixtures/) | Two example projects with their expected files, used by the tests |
