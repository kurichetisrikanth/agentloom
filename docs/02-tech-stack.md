# Technical stack

Versions are the latest on npm on 27 December 2026. All of them resolved together in a test install with no peer-dependency conflicts. That checks installation only, not behaviour. `npm audit` reported 0 vulnerabilities when Phase 1 installed the pinned versions, so no action was needed.

## Shape

A **static single-page web app**. No server, database or login. It runs locally with `npm run dev` or from any static host.

## Node

Use **Node 24, version 24.15 or newer**, on the laptop and in CI. Vitest 5, jsdom 31 and nanoid 6 do not support Node 25. Phase 1 pins it in `.nvmrc` and `engines`.

## Core

| Need | Choice | Version | Why |
|---|---|---|---|
| Language | TypeScript, strict | 7.1 | Types keep the model and compiler correct |
| UI | React | 19.3 | Required by the canvas library |
| Build | Vite | 8.4 | Fast, static output |
| Canvas | React Flow (`@xyflow/react`) | 13.1 | Nodes are React components, so the look is fully custom. MIT licence |
| Auto-layout | elkjs | 0.12 | Layered layout for workflows |
| State | Zustand | 5.1 | Small, works well alongside React Flow |
| Undo and redo | zundo | 2.3 | History for Zustand |
| Validation | Zod | 4.6 | Checks saved and imported data |
| Storage | Dexie (IndexedDB) | 4.4 | Projects stay in the browser |

## Look and interaction

| Need | Choice | Version | Why |
|---|---|---|---|
| Styling | Tailwind CSS | 4.3 | Design tokens as CSS variables |
| Components | shadcn/ui on Radix | radix-ui 1.10 | Accessible, and the code lives in the repo to customize |
| Class helpers | clsx, tailwind-merge, class-variance-authority | 2.1 / 3.7 / 0.7 | Required by shadcn/ui components |
| Fonts | Font files in `src/assets/fonts`, each with its licence | - | Bundled, so there are no runtime requests |
| Animation | Motion | 15.0 | Node, panel and drop feedback. Not installed yet: CSS is enough up to Phase 3 |
| Icons | lucide-react | 1.96 | One consistent set |
| Command menu | cmdk | 1.1 | Ctrl/Cmd+K |
| Text editor | CodeMirror 6 through `@uiw/react-codemirror`, with `@codemirror/lang-markdown` | 4.25 / 6.5 | Lighter than Monaco. Loaded when first opened |
| Panels | react-resizable-panels | 4.28 | Resizable palette, inspector and preview |
| Notifications | sonner | 2.0 | Toasts |

## Export and quality

| Need | Choice | Version | Why |
|---|---|---|---|
| Frontmatter | yaml | 2.9 | Reliable quoting and parsing |
| ZIP | fflate | 0.8 | Small, runs in the browser |
| IDs | nanoid | 6.0 | Short unique IDs |
| Unit tests | Vitest, Testing Library, jsdom | 5.1 / 16.3 / 31.3 | Compiler and components |
| Browser tests | Playwright | 1.66 | Real drag-and-drop and screenshots |
| Lint and format | Biome | 2.6 | One tool for both |
| CI | GitHub Actions | - | Check, test and build on each PR |
| Offline (Phase 10) | vite-plugin-pwa | 2.0 | Works offline after first load |

## Considered and not chosen

| Option | Reason |
|---|---|
| Next.js | Its strength is server features, and this app has no server |
| Electron or Tauri | Needs installing, which rules out using it at work |
| Mermaid | The overview reuses our own canvas, so diagrams match the app |
| tldraw | Better for free drawing than for typed nodes and connections |
| Monaco | Heavier than needed for Markdown |
| Backend with login | Adds cost and moves work content to a server |

## Hosting

Start with `npm run dev` on the laptop. In Phase 10, or straight after Phase 4 if needed, choose a static host so you can open the app at work. A hosted page may be publicly reachable even when the repository is private. Projects stay in each browser either way.
