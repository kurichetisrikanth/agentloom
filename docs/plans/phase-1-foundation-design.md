# Phase 1: Foundation and design

**Goal:** choose the visual style first, then build a running app shell in it.

## Before starting

- Phase 0 is Done
- The repository has a private GitHub remote, and the plan is merged to `main`
- Node 24.15 or newer (24.x) is installed

## Part A: Foundation

1. Scaffold Vite, React and strict TypeScript with the versions in [tech stack](../02-tech-stack.md). Pin exact versions, including Node in `.nvmrc` and `engines`, and commit the lockfile.
2. Set up Tailwind, shadcn/ui, Biome, Vitest, Playwright and the scripts named in `CLAUDE.md`.
3. Add a GitHub Actions workflow: check, test and build on each pull request.
4. Review the `npm audit` warnings and record what was decided.
5. Create the folders in [architecture](../03-architecture.md), and add a lint rule that stops `src/core` importing React or UI code.

## Part B: Design directions

6. Build **three clearly different directions** on one comparison page. Each shows the same small workflow: two agents with attached items, a decision, an approval gate, the dock and the inspector, in both themes.
7. **Stop and let the user choose.** Do not continue to Part C without an answer.
8. Record the chosen tokens in [UI design](../05-ui-design.md).

## Part C: Shell

9. Build the shell: edge-to-edge empty canvas, project menu, view switch, dock, library, inspector, command menu.
10. Build a component page showing every node type in every state: normal, hover, selected, drop target, dimmed, problem.

## Not included

Working drag-and-drop, saving, or file generation.

## Acceptance

- [ ] `npm install && npm run dev` works from a clean clone
- [ ] Check, test and build pass locally and in GitHub Actions
- [ ] The user has chosen a direction, and its tokens are recorded
- [ ] All node types can be told apart without reading or relying on colour
- [ ] Panels open, dock, hide and remember their state
- [ ] Both themes meet AA contrast

## Demo

Compare the three directions. After the choice, open the shell, switch theme, open the command menu and try focus mode.
