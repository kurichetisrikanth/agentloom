# UX and UI design

**Idea:** an infinite workspace where the workflow fills the screen and tools appear when needed. It should feel closer to a modern design tool than to a settings form.

## Layout (desktop, 1280 px and wider)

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
- **Dock** at the bottom centre: every item type, by drag or click. Keys `1` to `9`, in order: Agent, Instruction, Prompt, Skill, MCP tool, Decision, Ask user, Gate, Sub-flow. **Tools** opens a small tray of built-in tools to drag onto an agent. **Group** wraps the current selection.
- **Library** opens from the left: everything already created, searchable, ready to drag.
- **Inspector** appears on the right only when something is selected.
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

## Look

- Dark and light themes of equal quality, following the system setting
- Neutral layered surfaces with one signature accent for selection and main actions
- One hue per item type, always paired with an icon and label, never colour alone
- One hue reserved for approval gates and nothing else
- Sharp text and quiet borders. Blur only on floating panels, never on nodes, because it slows dragging
- An expressive but readable interface typeface and a matching monospace, both bundled
- No decoration that carries no information

**Choosing the style.** Phase 1 builds three clearly different directions using the same small workflow, for example "precise instrument", "warm paper studio" and "night control room". The user picks one or combines parts. The chosen colours, type, spacing, corners and motion values are recorded here as design tokens before the canvas is built.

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
| Edit text | `Enter` |
| Attach to the selected agent | `A` |
| Connect to another node | `C` |
| Insert a gate on the selected line | `G` |
| Tidy layout | `Shift+L` |
| Duplicate, delete | `Ctrl/Cmd+D`, `Delete` |
| All shortcuts | `?` |

Deleting an agent never deletes shared instructions or skills.

## Writing text

Instructions, prompts and skills open in a large focused editor with Markdown highlighting, size, detected `{{variables}}`, and the list of agents that use the text.

## First visit

Three choices: describe a goal and pick a template, import files, or a blank canvas. The starter example is a real workflow that can be exported immediately.

## Targets

- Dragging and panning stay smooth with 100 nodes on a normal laptop
- WCAG 2.2 AA in both themes
- Every action possible without a mouse
- A new user exports a working agent within 10 minutes
