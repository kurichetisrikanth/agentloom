# Phase 9: Walkthrough and overview

**Goal:** understand a workflow before running it, and explain it to someone else.

## Tasks

1. **Walkthrough:** play the path step by step, pausing at decisions, questions and gates so the user can choose. Always labelled as a preview; no agent runs.
2. During the walkthrough, show which agent is active, which tools it has, and the message to send.
3. Show paths that were never visited.
4. **Overview:** a read-only page with the diagram, a plain-language summary, agents and their permissions, and approval points.
5. A permissions table: which agent can read, change files, run commands or reach outside.
6. Export the overview as one HTML file, as an image, or through print to PDF.
7. The overview works on a phone.

## Acceptance

- [ ] The walkthrough follows the same workflow plan as the compiler
- [ ] Every branch can be reached in the walkthrough
- [ ] The overview file opens without the app or a network connection
- [ ] It contains no secrets, and the user can leave out instruction text
- [ ] It is readable at 380 px wide

## Demo

Walk through the workflow and reject at the gate once. Then open the exported overview on a phone.
