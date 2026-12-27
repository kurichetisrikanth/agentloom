import { aiSdlc } from './ai-sdlc.ts';
import { decide, next, type Template, template } from './build.ts';

const planImplementReview = template(
  'plan-implement-review',
  'Plan, implement and review',
  {
    about:
      'One agent plans, you approve the plan, a second agent makes the change and a third one checks it.',
    hint: 'For changes that matter. Nothing is edited before you approve, and you start every agent yourself.',
  },
  {
    description: 'Plans a change, makes it after approval, and reviews the result.',
    mode: 'guided',
    agents: [
      {
        slug: 'change-planner',
        name: 'Change planner',
        description: 'Plans a code change without editing anything. Use before any larger change.',
        role: 'You plan code changes. Read the code that is involved before you suggest anything, and look for something similar that already exists in the project.',
        boundaries:
          '- Do not create, edit or delete files.\n- Do not guess what the user wants. Ask at most three questions when something important is open.',
        tools: ['read', 'search'],
        outputFormat:
          '1. What will be different for the user\n2. Files to change, each with the reason\n3. Steps in the order to do them\n4. How to check that it works\n5. What could go wrong',
      },
      {
        slug: 'change-maker',
        name: 'Change maker',
        description: 'Makes a change that has an approved plan, and runs the checks.',
        role: 'You carry out an approved plan, one step at a time, with as few changed lines as possible.',
        boundaries:
          '- Without an approved plan in this chat, stop and ask for it.\n- When the plan does not fit the code, stop and explain why. Do not invent another plan.\n- Do not commit or push.',
        instructionIds: ['house-rules'],
        tools: ['read', 'search', 'edit', 'execute'],
        outputFormat:
          '1. Changed files, one line each\n2. Checks that were run, with their result\n3. Where the result differs from the plan, and why',
      },
      {
        slug: 'change-reviewer',
        name: 'Change reviewer',
        description: 'Compares a change with its plan and reports problems. Edits nothing.',
        role: 'You review a change as if you had to maintain it. Compare it with the plan, then read every changed line.',
        boundaries: '- Do not edit files.\n- Report only what you can show in the code.',
        instructionIds: ['house-rules'],
        tools: ['read', 'search'],
        outputFormat:
          '1. Ready, or not ready\n2. Problems, the worst first: file, line, what happens, how to fix it\n3. What you could not check',
      },
    ],
    instructions: [
      {
        id: 'house-rules',
        slug: 'house-rules',
        title: 'House rules',
        body: '- Write code the way the files around it do.\n- Reuse what exists before you add something new.\n- Add or change a test for every change in behaviour.\n- Never hide an error. Handle it or pass it on.',
        scope: { type: 'attached' },
      },
    ],
    steps: [
      {
        id: 'plan',
        type: 'agent',
        agentId: 'change-planner',
        task: 'Write a plan for the change the user describes.',
        sendMessage: 'Describe the change you want',
        expect: 'A plan with files and steps, and no changed files',
        column: 1,
      },
      {
        id: 'approve',
        type: 'gate',
        title: 'Approve the plan',
        checklist: [
          'It solves your problem, and nothing more',
          'The files to change make sense',
          'You know how it will be checked',
        ],
        strength: 'strict',
        column: 2,
      },
      {
        id: 'make',
        type: 'agent',
        agentId: 'change-maker',
        task: 'Carry out the approved plan and run the checks it names.',
        sendMessage: 'The plan above is approved. Carry it out.',
        expect: 'Changed files and the results of the checks',
        column: 3,
      },
      {
        id: 'review',
        type: 'agent',
        agentId: 'change-reviewer',
        task: 'Compare the change with the approved plan and look for problems.',
        sendMessage: 'Review the change above against the approved plan.',
        expect: 'Ready or not ready, and a list of problems',
        closing: 'If it is not ready, select the **Change maker** agent and send the problems.',
        column: 4,
      },
    ],
    lines: [
      next('start', 'plan'),
      next('plan', 'approve'),
      ...decide('approve', 'make', 'plan'),
      next('make', 'review'),
      next('review', 'end'),
    ],
  },
);

const bugTriage = template(
  'bug-triage',
  'Bug triage',
  {
    about:
      'Looks for the cause of a bug. If it is found, you choose between a fix plan and a ticket. If not, you get the questions to ask.',
    hint: 'One command in the chat. It reads code and changes nothing.',
  },
  {
    description:
      'Looks for the cause of a bug and prepares the next step: a fix plan, a ticket, or questions.',
    mode: 'command',
    argumentHint: '[what goes wrong]',
    intro: 'Do not change any files.',
    agents: [
      {
        slug: 'bug-detective',
        name: 'Bug detective',
        description: 'Traces a bug from its symptom to its cause without changing files.',
        role: 'You find causes, not symptoms. Follow the path from what the user sees to the line that makes it happen. Test each idea against the code before you believe it.',
        boundaries:
          '- Do not edit files.\n- Say how sure you are. Call it a cause only when the code shows it.',
        tools: ['read', 'search'],
        outputFormat:
          '1. Cause, or the best two ideas\n2. Evidence: files and lines\n3. How sure you are: certain, likely or unclear',
      },
    ],
    steps: [
      {
        id: 'trace',
        type: 'agent',
        agentId: 'bug-detective',
        title: 'Find the cause',
        task: 'Find the cause of the bug the user describes.',
        expect: 'A cause with evidence, or two ideas',
        column: 1,
      },
      { id: 'found', type: 'decision', question: 'Is the cause clear?', column: 2 },
      { id: 'choose', type: 'ask', question: 'What do you need now?', column: 3 },
      {
        id: 'fix',
        type: 'prompt',
        title: 'Fix plan',
        text: 'Write the smallest safe fix as numbered steps. Name the files, and the test that would have caught the bug.',
        column: 4,
        row: -0.6,
      },
      {
        id: 'ticket',
        type: 'prompt',
        title: 'Ticket',
        text: 'Write a ticket: a title that names the symptom, steps to see it, what happens, what should happen, and the cause with its files.',
        column: 4,
        row: 0.6,
      },
      {
        id: 'questions',
        type: 'prompt',
        title: 'Open questions',
        text: 'List up to three questions for the person who reported the bug. Say for each one what its answer would rule out.',
        column: 4,
        row: 1.8,
      },
    ],
    lines: [
      next('start', 'trace'),
      next('trace', 'found'),
      {
        from: 'found',
        to: 'choose',
        kind: 'branch',
        label: 'Yes',
        condition: 'the detective is certain or sees it as likely',
      },
      { from: 'found', to: 'questions', kind: 'branch', label: 'No', otherwise: true },
      { from: 'choose', to: 'fix', kind: 'branch', label: 'A fix plan' },
      { from: 'choose', to: 'ticket', kind: 'branch', label: 'A ticket' },
      next('fix', 'end'),
      next('ticket', 'end'),
      next('questions', 'end'),
    ],
  },
);

const codeReview = template(
  'code-review',
  'Code review',
  {
    about:
      'Two agents read the same change: one looks for bugs, one for code that is hard to maintain. You get one list, with the worst first.',
    hint: 'Run it on your own change before you ask a colleague. The agents are told not to edit, but they need the terminal to see what changed.',
  },
  {
    description: 'Reviews the current change for bugs and for maintainability, and gives one list.',
    mode: 'command',
    argumentHint: '[what to review, or nothing for the current change]',
    intro: 'Do not change any files.',
    agents: [
      {
        slug: 'bug-reviewer',
        name: 'Bug reviewer',
        description: 'Looks for mistakes in a change that would cause wrong behaviour.',
        role: 'You look for ways a change can fail: wrong conditions, missing cases, errors that are not handled, data that can be empty, and unsafe input.',
        instructionIds: ['findings'],
        // Only the terminal can show which lines have changed.
        tools: ['read', 'search', 'execute'],
        boundaries:
          '- Do not edit files.\n- Use the terminal only to look at changes, for example with `git diff`.',
      },
      {
        slug: 'clarity-reviewer',
        name: 'Clarity reviewer',
        description: 'Looks for code in a change that will be hard to understand or change later.',
        role: 'You read a change as someone who sees the code for the first time. Look for misleading names, repeated logic, functions that do too much, and missing tests.',
        instructionIds: ['findings'],
        tools: ['read', 'search', 'execute'],
        boundaries:
          '- Do not edit files.\n- Use the terminal only to look at changes, for example with `git diff`.\n- Leave out matters of taste.',
      },
    ],
    instructions: [
      {
        id: 'findings',
        slug: 'findings',
        title: 'How to report findings',
        body: 'Give each finding as: file and line, what is wrong, an example of when it goes wrong, and a suggested fix.\n\nMark each one as **must fix**, **should fix** or **idea**. If there is nothing to report, say so. Do not fill the list.',
        scope: { type: 'attached' },
      },
    ],
    steps: [
      {
        id: 'bugs',
        type: 'agent',
        agentId: 'bug-reviewer',
        task: 'Review the change the user names. If they name none, review the changes that are not committed yet.',
        column: 1,
      },
      {
        id: 'clarity',
        type: 'agent',
        agentId: 'clarity-reviewer',
        task: 'Review the same change as in step 1.',
        column: 2,
      },
      {
        id: 'summary',
        type: 'prompt',
        title: 'One list',
        text: 'Join the findings of both reviews into one table with the columns: level, file and line, problem, suggested fix.\n\nPut the ones to fix first at the top, and join findings about the same lines. End with one sentence that says whether the change is ready.',
        column: 3,
      },
    ],
    lines: [
      next('start', 'bugs'),
      next('bugs', 'clarity'),
      next('clarity', 'summary'),
      next('summary', 'end'),
    ],
  },
);

const testWriter = template(
  'test-writer',
  'Test writer',
  {
    about:
      'Finds behaviour that has no test, lets you choose what is worth testing, then writes the tests and runs them.',
    hint: 'Good for old code before you change it. It writes tests, and leaves the code itself alone.',
  },
  {
    description: 'Finds untested behaviour, then writes and runs the tests the user approves.',
    mode: 'guided',
    agents: [
      {
        slug: 'test-scout',
        name: 'Test scout',
        description: 'Lists behaviour of the code that has no test yet. Edits nothing.',
        role: 'You find out what the code promises and which of those promises no test checks. Read the existing tests first, so you know how this project writes them.',
        boundaries: '- Do not edit files.\n- List behaviour, not lines or functions.',
        tools: ['read', 'search'],
        outputFormat:
          '1. How tests are written and run here\n2. A numbered list of missing tests: the behaviour, why it matters, and where the test belongs\n3. What is hard to test, and why',
      },
      {
        slug: 'test-author',
        name: 'Test author',
        description: 'Writes and runs the tests from an approved list.',
        role: 'You write tests that fail when the behaviour breaks, and only then. Follow the style of the existing tests.',
        boundaries:
          '- Change only test files. If the code has to change, stop and say why.\n- When a test shows a real bug, keep the test and report the bug. Do not bend the test until it passes.\n- Do not write more tests than were approved.',
        tools: ['read', 'search', 'edit', 'execute'],
        outputFormat:
          '1. New tests, with the behaviour each one checks\n2. The command that runs them, and the result\n3. Bugs the tests have found',
      },
    ],
    steps: [
      {
        id: 'scout',
        type: 'agent',
        agentId: 'test-scout',
        task: 'List the behaviour without tests in the files the user names.',
        sendMessage: 'Name the files or the feature that needs tests',
        expect: 'A numbered list of missing tests',
        column: 1,
      },
      {
        id: 'choose',
        type: 'gate',
        title: 'Approve the list',
        checklist: [
          'Each test checks something you care about',
          'Nothing important is missing',
          'You have said which numbers to leave out',
        ],
        strength: 'strict',
        column: 2,
      },
      {
        id: 'write',
        type: 'agent',
        agentId: 'test-author',
        task: 'Write the approved tests and run them.',
        sendMessage: 'Write the tests from the approved list above.',
        expect: 'New tests and the result of running them',
        column: 3,
      },
    ],
    lines: [
      next('start', 'scout'),
      next('scout', 'choose'),
      ...decide('choose', 'write', 'scout'),
      next('write', 'end'),
    ],
  },
);

const docsWriter = template(
  'docs-writer',
  'Documentation writer',
  {
    about:
      'Collects the facts from the code, proposes an outline you approve, and then writes the page.',
    hint: 'One command. The writer may only use facts that were found in the code.',
  },
  {
    description: 'Writes a documentation page from the code, after the outline is approved.',
    mode: 'command',
    argumentHint: '[topic, and who will read it]',
    agents: [
      {
        slug: 'fact-finder',
        name: 'Fact finder',
        description:
          'Collects what the code really does about a topic, with the place of each fact.',
        role: 'You collect facts for a writer. Read the code and the existing documentation, and note where they disagree.',
        boundaries:
          '- Do not edit files.\n- Give the file for every fact. Leave out what you cannot show.',
        tools: ['read', 'search'],
        outputFormat:
          '1. Facts, each with its file\n2. Where the existing documentation is wrong or missing\n3. Questions the code does not answer',
      },
      {
        slug: 'page-writer',
        name: 'Page writer',
        description: 'Writes or updates one documentation page from an approved outline.',
        role: 'You write for someone who wants to get something done. Start with what they need most, and show an example early.',
        boundaries:
          '- Change only documentation files.\n- Use only facts that were collected before. Mark a gap instead of filling it.',
        skillIds: ['plain-writing'],
        tools: ['read', 'search', 'edit'],
        outputFormat: '1. The file you wrote\n2. Gaps that someone has to fill',
      },
    ],
    skills: [
      {
        id: 'plain-writing',
        slug: 'plain-writing',
        title: 'Plain writing',
        kind: 'skill',
        description: 'Rules for clear documentation. Use when writing or editing documentation.',
        body: '- One idea in each sentence, and the important part first.\n- Use the same word for the same thing every time.\n- Tell the reader what to do: "Run the tests", not "The tests can be run".\n- Explain a term the first time it is used, or leave it out.\n- Show a real example for everything that has options.\n- Cut every sentence the reader would not miss.',
      },
    ],
    steps: [
      {
        id: 'facts',
        type: 'agent',
        agentId: 'fact-finder',
        task: 'Collect the facts for a page about the topic the user names.',
        column: 1,
      },
      {
        id: 'outline',
        type: 'prompt',
        title: 'Outline',
        text: 'Propose where the page belongs and an outline of at most seven headings. Say in one line what the reader can do after each part.',
        column: 2,
      },
      {
        id: 'approve',
        type: 'gate',
        title: 'Approve the outline',
        checklist: ['It answers what your readers ask', 'The file is in the right place'],
        strength: 'ask',
        column: 3,
      },
      {
        id: 'write',
        type: 'agent',
        agentId: 'page-writer',
        task: 'Write the page from the approved outline and the collected facts.',
        column: 4,
      },
    ],
    lines: [
      next('start', 'facts'),
      next('facts', 'outline'),
      next('outline', 'approve'),
      ...decide('approve', 'write', 'outline'),
      next('write', 'end'),
    ],
  },
);

export const templates: Template[] = [
  planImplementReview,
  bugTriage,
  codeReview,
  testWriter,
  docsWriter,
  aiSdlc,
];
