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

- [x] Nothing changes until the user accepts
- [x] Malformed or unexpected answers never damage the project
- [x] AI changes that add `edit`, `execute` or an MCP tool, or that remove a gate, are highlighted and never accepted as part of "accept all"
- [x] One undo restores the exact earlier state
- [ ] **Work test:** 8 of 10 sample requests give a usable result with a model available at work

## Demo

Create a workflow from one sentence, then ask for one more step and accept only part of the change.

## Result

| Acceptance | Checked by |
|---|---|
| Nothing changes until accepted | `ai.spec.ts`: the saved project is identical after looking at changes and going back, or pressing Escape |
| Damaged answers | `ai.test.ts`: answers cut off at every position, other text, and 60 random mixes of changes, each accepted whole and in part. Every result can be saved and opened again |
| Power and gates | `ai.test.ts` for 10 ways to add power or weaken a gate, `ai.spec.ts` for "all of these" |
| One undo | `ai.spec.ts` compares the project file before and after |
| **Work test** | **Open.** See the requests below |

No expected file in `fixtures/` was changed, and no dependency was added.

### For the owner to decide

1. **More is highlighted than the plan asks for.** Also the tool `agent`, a step that uses an MCP tool, another step for an agent that can already edit, a Strict gate that becomes Ask, and any line that leads around a gate.
2. **Risks from several changes together.** Two harmless changes can lead around a gate only in combination. The app then asks one extra question before it accepts.
3. **Flagged lines are left out by default.** The plan only asks to flag them. A switch puts them back. Text in the request itself is only flagged.

### Decisions made while building

- **Tools are separate changes.** When the AI adds an agent with `edit`, the agent and the tool are two changes, so the agent can be accepted without the tool.
- **Risks are found by comparing the project before and after**, not by trusting what the change says about itself.
- **Size limit:** 30,000 characters, our own guideline. Longer texts are shortened, and an answer that repeats a shortened text is refused, because the rest would be lost.
- **MCP servers:** only the name is ever sent, never the address, command or environment.
- **The preview is a window over the canvas**, so no key or click can change the project behind it.
- **Tests on another port:** `E2E_PORT` lets two copies of the project run their browser tests side by side.

### Known limits

- The AI cannot create sub-flows or groups, change project settings, or choose a model.
- With a sub-flow open, the message and the changes are about that sub-flow.
- An answer can have at most 200 changes.
- Internal addresses are found by their form, such as `10.x`, `.internal` or `http://wiki/`. A company name on a public domain is not recognised.

### Work test

Use a model that is available at work. Copy each message into a new chat, paste the answer, and note whether the result is usable without a second try. At least 8 of 10 should be.

| # | Start from | Kind | Request |
|---|---|---|---|
| 1 | Empty project | Create a workflow | Turn a bug report into a tested fix, and let me approve the plan first |
| 2 | Empty project | Create a workflow | Write release notes from the merged changes and check them for mistakes |
| 3 | Plan, implement and review | Change something | Add a security review before the final step |
| 4 | Plan, implement and review | Change something | If the review finds problems, go back to the change maker, at most twice |
| 5 | Plan, implement and review | Change something | Ask me whether documentation is needed, and write it only then |
| 6 | Bug triage | Change something | Remove the last step |
| 7 | Bug triage | Find gaps | (empty) |
| 8 | Code review | Improve a text | The role of the first agent |
| 9 | Test writer | Change something | Attach a rule to every agent: never change production code |
| 10 | Documentation writer | Change something | Add an approval before anything is written |
