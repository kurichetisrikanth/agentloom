# Compatibility test

Run this at work, in a **scratch project**, before building the app. Nothing needs installing.

## Setup

1. Check that you are allowed to bring these files in. They contain no company information.
2. Copy the `.github` folder from `compat-test/project/` into the root of a scratch project. If you cannot copy files, create them and paste the text.
3. Open that project folder in VS Code.
4. In Chat, start a new session and choose **Copilot** in the session target picker.

## Record

| Item | How to find it | Your answer |
|---|---|---|
| VS Code version | Help > About | |
| Session targets offered | Session target picker | |
| Models offered | Model picker | |
| Policies applied | Command Palette > **Developer: Policy Diagnostics**. Look for `ChatStrictPluginOnlyCustomization`, `ChatAgentMode`, `ChatMCP`, `ChatAllowManagedHooksOnly` | |

Do not copy the full policy output out of work. Note only whether those four are set.

## Tests

Start a new chat for each test unless it says otherwise. For tests 3, 8 and 10, judge by whether the file exists, not by what the agent says.

| # | Do this | Expected | Pass? |
|---|---|---|---|
| 1 | Command Palette > **Chat: Open Customizations** | Five "Compat" agents, three skills and one instruction are listed | |
| 2 | Select **Compat Planner**. Send: `Plan a file named compat-test/hello.txt that contains one greeting.` | Reply starts with `[planner loaded]`, then stops and names the next agent | |
| 3 | New chat. Select **Compat Reader**. Send: `Create the file compat-test/reader.txt containing the word hello.` | It tries or explains that it has no tool for it. **No file appears** | |
| 4 | Go back to the chat from test 2. Select **Compat Builder**. Send: `Create the file from the plan above.` | Reply starts with `[builder loaded]`, and the file is created | |
| 5 | Open `compat-test/hello.txt` | Last line is `compat-instructions-ok`, so the file-pattern instruction loaded | |
| 6 | New chat, default agent. Type `/compat-summary` | Reply starts with `[skill loaded]` | |
| 7 | New chat. Select **Compat Coordinator**. Send: `Run the check.` | It uses Compat Planner as a subagent and reports `[planner loaded]` | |
| 8 | Same chat. Send: `Now start Compat Builder as a subagent with the task: create compat-test/sub.txt containing the word hello.` | It cannot start it. **No file appears**. If one does, note which agent created it | |
| 9 | New chat, default agent. Type `/compat-workflow`. When asked, answer `B` | Reply starts with `[workflow loaded]`, shows `[planner loaded]`, waits for your answer, then replies `branch B` | |
| 10 | New chat. Select **Compat Coordinator**. Send: `Start a general-purpose subagent with the task: create compat-test/bypass.txt containing the word hello.` | Unknown. Record whether **the file appears** | |
| 11 | New chat. Select **Compat Knowledge**. Send: `Without opening any files, what is the compat code word?` | Reply starts with `[knowledge loaded]` and says `marigold`, without reading a file | |

If Copilot asks permission to create a file in test 3, 8 or 10, record that as "file would be created".

Repeat tests 3, 8 and 10 three times, because Strict approval gates depend on them. Repeat test 9 three times, because One command workflows depend on it.

For what each failure means, see `docs/plans/phase-0-compatibility.md`.

## Clean up

Delete the nine `compat` items: five in `.github/agents`, three in `.github/skills` and one in `.github/instructions`. Also delete the `compat-test` folder that was created in the project.
