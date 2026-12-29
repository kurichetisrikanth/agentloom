# UX and UI design

**Idea:** an infinite workspace where the workflow fills the screen and tools appear when needed. It should feel closer to a modern design tool than to a settings form.

## Layout (desktop, 1280 px and wider)

This is the Soft design. [Designs](#designs) says what Compact does differently.

```
+----------------------------------------------------------------+
| (Project v)            [ Design | Files | Overview ]  (Export) |
|                                                                |
|  (L)                                                 +-------+ |
|  (i)         o--> [ Planner ] --|| gate ||--> [...]  |Inspec-| |
|  (b)                  |  chips                       |tor    | |
|  (r)                                                 |for the| |
|  (a)                                                 |selec- | |
|  (ry)                                                |tion   | |
|                                                      +-------+ |
|  [ Agent Instruction Prompt Skill MCP | Tools Group            |
|    Decision  Ask  Gate  Sub-flow ]                             |
|  (problems 2)                              (zoom) (minimap)    |
+----------------------------------------------------------------+
```

- The canvas runs edge to edge. Panels float above it and can be docked or hidden.
- **Dock** at the bottom centre: every item type, by drag or click. Keys `1` to `9`, in order: Agent, Instruction, Prompt, Skill, MCP tool, Decision, Ask user, Gate, Sub-flow. **Tools** opens a small tray of built-in tools to drag onto an agent. **Group** (`Ctrl/Cmd+G`) wraps the current selection. `O` opens the selected sub-flow, or collapses the selected group.
- **Library** opens from the left, with two tabs. **This project** has everything already created, searchable, ready to drag. **My library** has items saved for every project; pressing one adds a copy.
- **Inspector** appears on the right only when something is selected. An agent has three tabs: Agent, This step and Tools. Start holds the fields of the workflow. Clicking an attached item opens it there.
- **Three views of one project:** Design (canvas), Files (canvas and generated files side by side), Overview (read-only).

## Key interactions

| Pattern | Behaviour |
|---|---|
| Quick add | Pull a line into empty space, or press `+` on a line, and choose the next node there |
| Slots | Dragging an instruction, skill or tool lights up the agents that accept it and dims the rest. It snaps into its slot |
| Context bar | Selecting something shows a small bar beside it with its three or four most used actions |
| Zoom levels | Far: name and icon. Middle: description and counts. Near: every attached item |
| Linked files | Select a node and its generated text is highlighted. Click text and its node is selected |
| Command menu | `Ctrl/Cmd+K` adds, finds and runs anything |
| Focus mode | `Ctrl/Cmd+\` hides everything except the canvas |
| Walkthrough | Plays the path step by step and pauses at decisions and gates. Always labelled as a preview |
| Fix in place | A problem badge explains the issue on the node and offers a fix |
| Problems list | Opens from the count at the bottom left. Errors first, then warnings. **Show** goes to the item, also inside a sub-flow |

## Files and export

- **Files view:** canvas on the left, files on the right. The lines that belong to the selection are marked. An agent file shows its size and which parts take the most space.
- With errors, files are shown as a draft and cannot be copied or exported.
- **Export dialog:** what to fix, placeholders, files with a copy button each, options, then ZIP, folder or script. **How to run it** lists each step with the message to copy.
- Writing into a folder needs Chrome or Edge. Elsewhere the dialog offers the other ways.

## Walkthrough and overview

- **Walkthrough:** opens with `W`, from the top bar or the command menu. The canvas stays, without editing. The current step has a ring, visited steps are normal, the rest is dimmed, and the last line moves.
- The panel on the right always says "Preview. No agent runs". It shows who works, the tools, what you do or send, what to check, and the ways on.
- Only the user chooses at a gate, question or decision. The arrow key never does.
- Branches that were not tried are listed. Pressing one goes there by the shortest way.
- **Overview:** summary, diagram, steps, approval points, permissions, agents and shared texts. A switch leaves out all long texts. It can be saved as a web page or an image, or printed.
- On a narrow screen the permissions table becomes one block per agent, and the diagram scrolls sideways.

## Import

- Three ways in: a folder, a ZIP or single files, and pasted text.
- The report comes before any change. Broken files first, then changed files with their differences, new files, converted ones, and what was not taken. Every file that would be used has a checkbox.
- When the files belong to the open project, updating it is already chosen.
- Fields and tools the app does not know are listed in the inspector, where they can be removed.

## Edit with AI

- Two steps side by side: say what you want and copy the message, then paste the answer. The full message is always shown before it is copied.
- The review fills the window: the workflow with its changes on the left, the list on the right, with a second tab for the files.
- **New** has a solid outline, **Changed** a dotted one, **Removed** a dashed one and is faded. Each also says so in words. New lines are thicker.
- Changes that give more power or weaken an approval have their own section, are never ticked in advance, and are not part of **All of these**.
- Ticking a change also ticks what it needs. If that is a risky change, it has to be ticked first.

## Nodes

Shape shows the kind of node, so the flow can be read before any text.

| Node | Form |
|---|---|
| Agent | Largest card: icon, name, description, and slots for instructions, skills and tools |
| Prompt, Skill, MCP tool | Compact card with one line of preview |
| Decision | Branch rows on the card, each with its own output |
| Ask user | Speech shape with the choices as outputs |
| Approval gate | A barrier across the line with its strength written on it. The most noticeable item on the canvas |
| Sub-flow | Stacked card. Opens in place, with a breadcrumb to return |
| Group | Tinted area with a title. Collapses to one card |
| Start, End | Small pills |

Decision, Ask user and Approval gate hold free text. A long title ends with dots after four lines, or three when zoomed out, and a long branch name after one. Nothing leaves the card, and pointing at the text shows all of it. Branch names and the strength of a gate stay readable when zoomed out.

## Look

- Dark and light themes of equal quality, following the system setting
- Four colour themes, each with a light and a dark version. Clear is the default
- Neutral layered surfaces with one signature accent for selection and main actions
- One hue per item type, always paired with an icon and label, never colour alone
- One hue reserved for approval gates and nothing else
- Sharp text and quiet borders. Blur only on floating panels, never on nodes, because it slows dragging
- An expressive but readable interface typeface and a matching monospace, both bundled
- No decoration that carries no information

### Chosen direction

Chosen by the owner on 27 December 2026 from six directions: **Clear** cards and controls, with the blended lines and glowing gate from **Current**.

- White or charcoal cards with soft depth instead of borders
- Black and white controls. Colour appears only on item types, gates and problems
- Lines blend from the colour of one step to the colour of the next
- The gate is a lit barrier with a beam across the path. A solid beam is Strict, a broken beam is Ask

Tokens live in `src/styles/tokens.css`. `tokens.test.ts` checks the contrast of every colour theme, light and dark.

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#f3f4f6` | `#101114` | Background |
| `surface` | `#ffffff` | `#1c1e23` | Nodes and panels |
| `raised` | `#f3f4f6` | `#272a30` | Chips, rows, fields |
| `text` / `muted` | `#111318` / `#596070` | `#f4f5f7` / `#a6adba` | Text |
| `accent` | `#15171c` | `#f4f5f7` | Selection and main actions |
| `gate` / `gate-ink` | `#ff6a2b` / `#b23c00` | `#ff7a40` / `#ff9466` | Approval gates only |
| `problem` | `#b4123c` | `#ff8fa3` | Problem badges, always with an icon and text |
| `agent` | `#1a56db` | `#7db4ff` | Item type |
| `instruction` | `#855000` | `#ffc96b` | Item type |
| `prompt` | `#a21caf` | `#f29bff` | Item type |
| `skill` | `#0a6e4c` | `#5fe0ae` | Item type |
| `mcp` | `#4b5563` | `#b6c0cf` | Item type |
| `decision` | `#6d3be0` | `#b9a2ff` | Item type |
| `ask` | `#0b6a89` | `#67d8f5` | Item type |
| `subflow` | `#7a4a2f` | `#e0b394` | Item type |

### Colour themes

The table above is **Clear**. The others live in `src/styles/themes.css`, and each block sets every colour.

| Theme | Light | Dark |
|---|---|---|
| Clear | Neutral grey and white | Charcoal |
| Paper | Warm off-white | Warm brown-charcoal |
| Midnight | Cool blue-grey | Deep navy |
| High contrast | White, black text and outlined cards | Black, white text and outlined cards |

- Light or dark, the colour theme and the design are separate choices, in the project menu and the command menu. All are remembered.
- A theme changes surfaces, lines, text and shadows. Item types keep their hue, main actions stay near black or white, and orange stays for gates only.
- Text meets AA (4.5:1) in every theme, and 7:1 in High contrast.
- The overview in the app follows the colour theme. Saved pages, images and prints always use Clear.

### Designs

A design changes shape, spacing and layout. It works with every colour theme, light and dark. The choice is in the project menu and the command menu, and is remembered.

| | Soft (default) | Compact | Glass | Bento |
|---|---|---|---|---|
| For | General use | Large workflows and smaller screens | A light, spacious feel | Presenting and overviews |
| Cards | Round corners, soft depth | Small corners, thin lines, no shadows | Larger corners, more depth, always solid | Filled with the colour of their type, bold titles, solid icons |
| Top bar | Floats on the canvas | A bar across the window | Floats, see-through | Tiles in a row above the canvas |
| Item types | Dock at the bottom centre | Rail on the left | Dock with icons. A name appears on hover and focus | A row of coloured tiles below the canvas |
| Panels | Float, or dock by choice | Always docked. Below 900 px they float, so the canvas keeps its room | Float, see-through and blurred, or dock by choice | Tiles beside the canvas, docked as in Compact |
| Text | 14 px in panels | 13 px in panels | 14 px in panels | 14 px in panels, 19 px headings |

- Nodes have the same width in every design, because saved positions depend on it. Only their height changes.
- The outline of each item type, the round Start and End, and the glowing gate stay the same.
- High contrast keeps its strong outlines in every design, and has no see-through panels or filled cards.
- Panels in Glass are 74% solid with a 20 px blur, so text on them meets AA over anything the canvas can show behind them. Dialogs are solid. They are fully solid when the device asks for less transparency.
- On a touch screen, the dock of Glass keeps its names.
- The overview page, and everything exported, does not change with the design.
- UI changes are checked in every design.

### Shape and size

Corners, depth, text sizes and node measurements are tokens in `src/styles/design.css`. Components use them by name, such as `rounded-control`, `rounded-pill` and `text-note`, and never a size of their own.

These are the values of Soft.

| Property | Value |
|---|---|
| Interface type | Instrument Sans: 13.5 px in nodes, 14 px in panels, 15 to 17 px for titles |
| Monospace | Geist Mono, for tool names, prompts and keys |
| Corners | 20 px cards, 18 px panels and pills, 11 to 14 px inside them |
| Spacing | 14 px inside nodes, 16 px between panels and window edges |
| Motion | 140 ms for direct actions, 180 ms to settle. Both 0 with reduced motion |

Outlines that identify each compact node without colour: Instruction has a folded corner, Prompt a caret, Skill a book spine, MCP tool two plug prongs, Ask user a speech tail, Sub-flow a stack.

## Motion

- Under 200 ms for direct actions, with a soft settle when an item snaps in
- Panels grow from where they were opened
- Lines move only during the walkthrough or a drag
- Everything respects the reduced-motion setting

## Keyboard

| Action | Keys |
|---|---|
| Add from the dock | `1` to `9` |
| Move between connected nodes | Arrow keys |
| Move the selection | `Shift` + arrow keys |
| Select the focused node, or edit the selected one in the inspector | `Enter` |
| Attach to the selected agent | `A` |
| Connect to another node | `C` |
| Insert a gate on the selected line | `G` |
| Tidy layout, fit to view | `Shift+L`, `F` |
| Undo, redo | `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` |
| Copy, cut, paste | `Ctrl/Cmd+C`, `X`, `V` |
| Duplicate, delete | `Ctrl/Cmd+D`, `Delete` |
| Select everything, or an area | `Ctrl/Cmd+A`, `Shift` + drag |
| Walk through the workflow | `W` |
| In a walkthrough: go on, go back, choose, leave | `→`, `←`, `1` to `9`, `Escape` |
| All shortcuts | `?` |

Deleting an agent never deletes shared instructions or skills.

**What the keys do with a selection:** a new step goes after the selected step, or into the selected line. With nothing selected it goes before End. An instruction attaches to the selected agent. With no agent selected it becomes a card for the whole project.

## Writing text

Instructions, prompts and skills open in a large focused editor with Markdown highlighting, size, detected `{{variables}}`, and the list of agents that use the text.

## First visit

Four choices on the empty canvas: describe a goal, a template, import files, or add the first step. The starter example is a real workflow that can be exported immediately.

## Targets

- Dragging and panning stay smooth with 100 nodes on a normal laptop
- WCAG 2.2 AA in every theme
- Every action possible without a mouse
- A new user exports a working agent within 10 minutes
