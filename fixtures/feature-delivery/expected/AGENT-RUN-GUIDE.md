# Run guide: Feature delivery

## 1. Add the files

Extract the ZIP into an empty folder first. Then copy the `.github` folder into the root of your project.

| File | If it already exists |
|---|---|
| `.github/agents/planner.agent.md` | Compare before replacing |
| `.github/agents/implementer.agent.md` | Compare before replacing |
| `.github/agents/reviewer.agent.md` | Compare before replacing |
| `.github/skills/feature-request/SKILL.md` | Compare before replacing |
| `.github/instructions/typescript-tests.instructions.md` | Compare before replacing |

Placeholders to fill in: none. Settings to change: none.

## 2. Check that Copilot found them

1. Open the project folder in VS Code.
2. In the Command Palette, run **Chat: Open Customizations**.
3. Check that **Planner**, **Implementer**, **Reviewer**, `feature-request` and `typescript-tests` are listed.

## 3. Run the workflow

Start a new chat with **Copilot** as the session target. Use the same chat for every step.

| Step | Select agent | Send | You should get |
|---|---|---|---|
| Optional | Default agent | `/feature-request` followed by the rough idea | A clear feature request |
| 1 | **Planner** | Your feature request | A plan, then it stops |
| **Approval** | - | Check the plan (section 4) | - |
| 2 | **Implementer** | `Implement the approved plan above.` | Changed files and test results |
| 3 | **Reviewer** | `Review the changes above against the plan.` | A verdict and list of problems |

## 4. Approval: Approve plan

Strength: **Strict**. Planner has no edit or terminal tools, and other agents cannot start Implementer. Work continues only when you start it.

Check that:

- The plan covers the whole request
- The list of files looks right
- Open questions are answered

To reject, stay with **Planner** and say what to change. After 3 rejections, rewrite the request.

## 5. If something goes wrong

| Problem | Try |
|---|---|
| Agent not listed | Check that the folder is at the project root and the session target is **Copilot** |
| Skill not listed | The folder name and `name` in `SKILL.md` must be identical |
| Still missing | Run **Developer: Policy Diagnostics**. Your organization may restrict custom files |
| An agent says earlier work is missing | Use the same chat, or paste the earlier result into your message |
