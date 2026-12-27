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

- [ ] Every rule V01 to V20 has tests and a message that says how to fix it
- [ ] The preview is identical to the exported files
- [ ] Folder write and the setup script never replace an existing file without asking. The ZIP never contains `copilot-instructions.md`
- [ ] The setup script handles quotes, `$`, backticks and Telugu text correctly on Windows and Linux
- [ ] **Work test:** the "Done means" scenario in [requirements](../00-requirements.md) passes

## Demo

Introduce three mistakes, fix them from the problems list, export, and run at work.
