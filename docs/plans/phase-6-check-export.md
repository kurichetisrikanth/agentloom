# Phase 6: Check, preview and export

**Goal:** catch mistakes before they reach work, and make moving files across painless. This completes v1.

## Tasks

1. All validation rules in the [target spec](../04-copilot-target-spec.md), with badges on nodes, a problems list and one-click fixes where safe.
2. **Files view:** canvas and generated files side by side, linked both ways.
3. Size per agent file, showing which instruction takes the most space.
4. Export dialog: file list, warnings, options, and four ways out:
   - ZIP
   - Copy one file
   - Write into a chosen folder, in browsers that support it, showing differences before replacing anything
   - A setup script for PowerShell or Bash that creates the files and refuses to overwrite
5. Help merging `MERGE-copilot-instructions.md`: copy the marked block, or paste the existing file and get the merged text. The ZIP route tells the user to extract to an empty folder first.
6. Optional `.mcp.json`.
7. List of placeholders still to fill in.
8. Run panel after export: each step with a Copy button for the message to send.

## Acceptance

- [x] Every rule V01 to V20 has tests and a message that says how to fix it
- [x] The preview is identical to the exported files
- [x] Folder write and the setup script never replace an existing file without asking. The ZIP never contains `copilot-instructions.md`
- [ ] The setup script handles quotes, `$`, backticks and Telugu text correctly on Windows and Linux
- [ ] **Work test:** the "Done means" scenario in [requirements](../00-requirements.md) passes

## Demo

Introduce three mistakes, fix them from the problems list, export, and run at work.

## Result

| Acceptance | Checked by |
|---|---|
| Every rule | `validate.test.ts`: V01 to V24. Every message says what to change |
| Preview equals export | `check.spec.ts` compares each file on screen with the downloaded ZIP |
| Nothing replaced without asking | `check.spec.ts` for the folder, also when a file changes after the comparison. `script.test.ts` for the script |
| Quotes, `$`, backticks, Telugu | `script.test.ts` runs the scripts and compares the bytes. Bash and PowerShell 7 passed on macOS. The CI job `scripts` runs them on Linux and Windows, including Windows PowerShell 5.1. **Tick this when that job has passed** |
| Work test | **Open.** Only the owner can run it |

No expected file in `fixtures/` was changed.

### Decisions made while building

- **Draft files:** files are shown while there are errors, but cannot be copied or exported.
- **Fixes:** offered only where the result is clear. Other problems have only **Show**. Every fix is one undo step.
- **Size limit:** the 10,000 character guideline can be changed in the project settings, up to 30,000.
- **`.mcp.json`:** holds the servers described in the app, with `${NAME}` for secrets. Servers marked as already set up at work are left out.

### Accepted by the owner on 27 December 2026

1. **V24, warning.** A step asks its agent to use an MCP tool that is not enabled for it. The app already warned about this, but without a rule number.
2. **V02 covers more than planned.** It also reports two MCP servers with the same name.
3. **Project file.** The export can include `agentloom.project.json`. It was in the architecture but not in this plan. Off by default.

### Also fixed

- `Enter` on a focused step did nothing. It now selects the step.
- Closing the Tools tray could take the keyboard focus from a window opened right after it.

### Known limits

- Writing into a folder works only in Chrome and Edge.
- An existing `.mcp.json` at work has to be merged by hand.
- GitHub's docs do not say whether `${NAME}` is filled in inside an MCP server's `url`. Test it at work before relying on it.
