# Phase 8: Edit with AI

**Goal:** describe a change in plain language and see it on the canvas, using any AI chat you already have. No API key, no backend and no network calls.

## How it works

1. The user writes, for example, "add a security review before the final step".
2. The app creates a message containing the request, the relevant part of the project and the allowed changes. The user copies it.
3. The user pastes it into any AI chat, such as Copilot at work, and copies the answer back.
4. The app checks the answer and shows proposed changes on the canvas: added, changed and removed.
5. The user accepts all, some or none. Accepting is one undo step.

## Tasks

1. Define a small set of change operations: add, update, remove, attach, connect. The AI returns only these, never a whole project.
2. Build the message with a size limit, and a choice of whole workflow or selection only.
3. Read answers that have extra text around them.
4. Check with Zod and the validator. If it fails, offer a ready-made correction message to copy.
5. Show changes on the canvas and in the files.
6. Ready-made requests: create a workflow from a goal, improve this instruction, find gaps in this workflow.
7. Show exactly what will be copied, and flag text that looks like a secret or an internal address.

## Acceptance

- [ ] Nothing changes until the user accepts
- [ ] Malformed or unexpected answers never damage the project
- [ ] AI changes that add `edit`, `execute` or an MCP tool, or that remove a gate, are highlighted and never accepted as part of "accept all"
- [ ] One undo restores the exact earlier state
- [ ] **Work test:** 8 of 10 sample requests give a usable result with a model available at work

## Demo

Create a workflow from one sentence, then ask for one more step and accept only part of the change.
