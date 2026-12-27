# Run guide: Triage bug

## 1. Add the files

Extract the ZIP into an empty folder first. Then copy the `.github` folder into the root of your project.

| File | If it already exists |
|---|---|
| `.github/agents/investigator.agent.md` | Compare before replacing |
| `.github/skills/triage-bug/SKILL.md` | Compare before replacing |

Placeholders to fill in: none. Settings to change: none.

## 2. Check that Copilot found them

1. Open the project folder in VS Code.
2. In the Command Palette, run **Chat: Open Customizations**.
3. Check that **Investigator** and `triage-bug` are listed.

## 3. Run the workflow

Start a new chat with **Copilot** as the session target and the default agent selected. Type `/triage-bug` followed by the bug description.

| Step | What happens | What you do |
|---|---|---|
| 1. Investigate | **Investigator** runs as a subagent and its result is shown | Wait |
| 2. Was the cause found? | Copilot chooses a branch and says why | Check the reason |
| 3. What would you like next? | Copilot asks and waits | Answer **Fix plan** or **Issue text** |
| 4. Fix plan | You get a fix plan | Finished |
| 5. Issue text | You get text for an issue | Finished |
| 6. Questions | You get questions that would help find the cause | Finished |

You will see only the steps on the chosen path. Copilot follows these steps as guidance; nothing enforces the order.

## 4. Approvals

This workflow has no approval gates.

## 5. If something goes wrong

| Problem | Try |
|---|---|
| Agent not listed | Check that the folder is at the project root and the session target is **Copilot** |
| Skill not listed | The folder name and `name` in `SKILL.md` must be identical |
| Still missing | Run **Developer: Policy Diagnostics**. Your organization may restrict custom files |
