# AgentLoom

A web app for designing GitHub Copilot agents and workflows on a drag-and-drop canvas. You export the result as files, copy them into a project at work, and run them in VS Code Copilot. Nothing has to be installed at work.

There is no server, account or API key. Projects are saved in your browser.

## Watch the demo

Three short videos with captions follow one workflow from an empty canvas to a finished code change. Each link downloads an MP4 file.

| Video | What it shows | Length |
|---|---|---|
| [1. Run the app and create a workflow](https://github.com/kurichetisrikanth/agentloom/releases/download/demo-videos/phase-1-run-the-app-and-create-a-workflow.mp4) | Install and start the app, then add two agents, an approval gate and shared rules | 2:58 |
| [2. Export into a VS Code project](https://github.com/kurichetisrikanth/agentloom/releases/download/demo-videos/phase-2-export-into-a-vscode-project.mp4) | Export the ZIP, copy the files into a project and check that Copilot finds them | 2:06 |
| [3. Run on another machine](https://github.com/kurichetisrikanth/agentloom/releases/download/demo-videos/phase-3-run-on-another-machine.mp4) | Run the workflow in Copilot, approve the plan and review the change | 2:10 |

## What you need

| To | You need |
|---|---|
| Run the app | [Node.js](https://nodejs.org) 24, version 24.15 or newer (not 25). It includes npm |
| Use the app | A current browser. Writing straight into a folder works only in Chrome and Edge |
| Get the code | [Git](https://git-scm.com), and access to this repository |
| Use the exported files | VS Code with GitHub Copilot, on the machine where the agents run |

Check your Node version with `node -v`. If you use nvm, `nvm install` in the project folder installs the right one.

## Start the app

The first time:

```
git clone https://github.com/kurichetisrikanth/agentloom.git
cd agentloom
npm install
npm run dev
```

Open the address shown in the terminal, usually <http://localhost:5173>. Press `Ctrl+C` in the terminal to stop the app.

After that, run `npm run dev` in the project folder. After getting a newer version with `git pull`, run `npm install` again first.

## Use the files at work

1. In the app, export the workflow as a ZIP.
2. At work, extract it into an empty folder, then copy the files into the root of your project. This way no existing file is replaced by accident.
3. If the ZIP has a `MERGE-copilot-instructions.md`, add its marked block to your `.github/copilot-instructions.md`.
4. In VS Code, open that project folder and run **Chat: Open Customizations** from the Command Palette. Your agents and skills should be listed.
5. Follow `AGENT-RUN-GUIDE.md` from the ZIP. It says which agent to select and what to send.

If an approval must be enforced, use the **Guided** run mode with a **Strict** gate. In the other modes, Copilot is only told to wait.

## Keep your projects safe

Projects exist only in the browser you made them in. Clearing its data deletes them, so save a project file now and then. You can open that file in any browser.

The browser keeps projects separately for each address. If they seem to be missing, check that the port, such as `5173`, is the same as before.

## Tech stack

`npm install` installs all of this. Exact versions are in [`package.json`](package.json), and the reasons are in [the tech stack document](docs/02-tech-stack.md).

| Part | Used |
|---|---|
| Language | TypeScript 7 |
| Interface | React 19, Tailwind CSS 4, Radix, lucide icons |
| Build and dev server | Vite 8 |
| Canvas | React Flow 13, with elkjs for tidy layout |
| State and undo | Zustand 5, zundo |
| Saving in the browser | Dexie (IndexedDB) |
| Checking data | Zod 4 |
| Text editor | CodeMirror 6 |
| Export | yaml, fflate (ZIP) |
| Tests and code checks | Vitest 5, Playwright, Biome |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app |
| `npm run build` | Builds the app as a static site in `dist/` |
| `npm run preview` | Serves the built app, usually on <http://localhost:4173>. Run the build first |
| `npm run check` | Checks code style and types |
| `npm run fix` | Fixes code style |
| `npm test` | Runs the unit tests |
| `npm run e2e` | Builds the app and runs the browser tests |

Before the first `npm run e2e`, install its test browser with `npx playwright install chromium`.

## If it does not start

| Problem | Fix |
|---|---|
| `Unsupported engine` warning, or errors during install | Install Node 24.15 or newer, then run `npm install` again |
| `vite: command not found` | Run `npm install` first |
| The address does not open | Use the one shown in the terminal. The port changes when 5173 is in use |

## Folders

| Folder | What it holds |
|---|---|
| `src/core/` | Project model, checks, and the code that writes and reads Copilot files. No interface code |
| `src/features/` | The parts of the interface, such as canvas, export and import |
| `src/state/`, `src/storage/` | The open project, undo and saving |
| `e2e/` | Browser tests |
| `fixtures/` | Two example projects with their expected files, used by the tests |
| `docs/` | The documents below |

## Documents

| File | What it holds |
|---|---|
| [`docs/02-tech-stack.md`](docs/02-tech-stack.md) | Libraries, versions and reasons |
| [`docs/03-architecture.md`](docs/03-architecture.md) | Data model, compiler, folder layout |
| [`docs/04-copilot-target-spec.md`](docs/04-copilot-target-spec.md) | Exact Copilot file formats |
| [`docs/05-ui-design.md`](docs/05-ui-design.md) | Canvas, look and interactions |
| [`docs/06-features.md`](docs/06-features.md) | What the app includes and leaves out |
| [`CLAUDE.md`](CLAUDE.md) | Standing instructions for Claude Code |

## License and copyright

Copyright (c) 2026 Srikanth Kuricheti. Released under the [MIT License](LICENSE).

## Disclaimer

AgentLoom is an independent project. It is not affiliated with, endorsed by or sponsored by GitHub or Microsoft. GitHub, GitHub Copilot and Visual Studio Code are trademarks of their respective owners.

The software is provided "as is", without warranty of any kind. Review the exported files, and any changes that agents make, before you use them. You are responsible for following your organization's policies.
