import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { centre, dock, downloadText, drag, line, node, saved, threeAgents } from './helpers';

const inspector = (page: Page) => page.locator('#inspector');
const field = (page: Page, label: string) => inspector(page).getByLabel(label, { exact: true });
const fill = async (page: Page, values: Record<string, string>) => {
  for (const [label, text] of Object.entries(values)) await field(page, label).fill(text);
};
const tab = (page: Page, name: string) => inspector(page).getByRole('tab', { name }).click();
const dialog = (page: Page) => page.getByRole('dialog');
const openExport = (page: Page) =>
  page.getByRole('button', { name: 'Export', exact: true }).click();
const project = async (page: Page) => JSON.parse(await downloadText(page));
async function settings(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Find an item or a command').fill('Project settings');
  await page.keyboard.press('Enter');
}
async function unzip(page: Page) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download ZIP' }).click();
  const file = await waiting;
  const entries = Object.entries(unzipSync(readFileSync(await file.path())));
  return {
    name: file.suggestedFilename(),
    files: Object.fromEntries(entries.map(([path, data]) => [path, strFromU8(data)])),
  };
}

/** Two connected agents and one prompt, written from an empty canvas. */
async function build(page: Page) {
  await page.goto('/');
  await page.keyboard.press('1');
  await expect(node(page, 'Agent Agent')).toBeFocused();
  await fill(page, {
    Name: 'Planner',
    Description: 'Creates a plan. Use before any coding.',
    Role: 'You are a careful planner.',
    Boundaries: 'Do not change files.',
    'Output format': '1. Steps\n2. Risks',
  });
  await tab(page, 'This step');
  await fill(page, { Task: 'Write a plan for the request.', 'You should get': 'A plan' });
  await node(page, 'Agent Planner').click();
  await page.keyboard.press('1');
  await expect(node(page, 'Agent Agent')).toBeFocused();
  await fill(page, { Name: 'Builder', Description: 'Builds the plan.', Role: 'You write code.' });
  await tab(page, 'This step');
  await fill(page, { Task: 'Build the plan.' });
  await tab(page, 'Tools');
  await inspector(page)
    .getByRole('switch', { name: /Create and change files/ })
    .click();
  await node(page, 'Agent Builder').click();
  await page.keyboard.press('3');
  await expect(node(page, 'Prompt Prompt')).toBeFocused();
  await fill(page, { Name: 'Summary', Text: 'Summarize the change for {{audience}}.' });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await page.waitForTimeout(300);
  await node(page, 'Start').click();
  await fill(page, {
    'Workflow name': 'Small feature',
    Description: 'Plans and builds a small feature.',
    'Argument hint': '[feature]',
  });
}

test('two agents and a prompt, from an empty canvas to a ZIP', async ({ page }, info) => {
  await build(page);
  await openExport(page);
  await expect(dialog(page).getByText('is lost the next time you export')).toBeVisible();
  await expect(dialog(page).getByText('Fix these first')).toHaveCount(0);
  const { name, files } = await unzip(page);
  expect(name).toBe('untitled-project-copilot.zip');
  expect(Object.keys(files).sort()).toEqual([
    '.github/agents/builder.agent.md',
    '.github/agents/planner.agent.md',
    '.github/skills/small-feature/SKILL.md',
    'AGENT-RUN-GUIDE.md',
  ]);
  expect(files['.github/agents/builder.agent.md']).toBe(
    '---\nname: Builder\ndescription: Builds the plan.\ntools:\n  - read\n  - search\n  - edit\n---\n# Role\n\nYou write code.\n',
  );
  const skill = files['.github/skills/small-feature/SKILL.md'];
  expect(skill).toContain('Start the **Planner** agent as a subagent with this task:');
  expect(skill).toContain('Summarize the change for {{audience}}.');
  expect(skill).toContain('- `audience`');
  await info.attach('files', { body: JSON.stringify(files, null, 2) });
  // Reloading keeps every field.
  await page.keyboard.press('Escape');
  const before = await project(page);
  await saved(page);
  await page.reload();
  expect(await project(page)).toEqual(before);
});

test('export says what is missing and shows where', async ({ page }) => {
  await threeAgents(page);
  await openExport(page);
  await expect(dialog(page).getByText('Fix these first')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download ZIP' })).toBeDisabled();
  await dialog(page)
    .getByRole('button', { name: /^Show: Agent "Agent 2"/ })
    .click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(node(page, 'Agent Agent 2')).toBeFocused();
  await expect(field(page, 'Name')).toHaveValue('Agent 2');
  await expect(inspector(page).getByText('Needed before you can export.')).toHaveCount(2);
});

test('a shared instruction is edited once, in the large editor', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 2').click();
  await page.keyboard.press('2');
  const chip = node(page, 'Agent Agent 2').getByRole('listitem').first();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await drag(
    page,
    await centre(page.getByText('On 1 agent')),
    await centre(node(page, 'Agent Agent 3')),
  );
  await expect(page.getByText('On 2 agents')).toBeVisible();
  await chip.click();
  await expect(inspector(page).getByRole('heading', { name: 'Instruction' })).toBeVisible();
  await expect(inspector(page)).toContainText(
    'Used by Agent 2 and Agent 3. A change here changes it everywhere.',
  );
  const open = inspector(page).getByRole('button', { name: 'Open text in the large editor' });
  await open.click();
  const editor = dialog(page).getByRole('textbox');
  await expect(editor).toBeFocused();
  await page.keyboard.type('# Style\nUse {{language}} and {{TEAM_NAME}}.');
  await expect(dialog(page)).toContainText('From the conversation');
  await expect(dialog(page)).toContainText('To fill in at work');
  await expect(dialog(page)).toContainText('43 characters, 2 lines');
  await expect(dialog(page)).toContainText('Used by Agent 2 and Agent 3.');
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await expect(field(page, 'Text')).toHaveValue('# Style\nUse {{language}} and {{TEAM_NAME}}.');
  // All the typing is one undo step.
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(field(page, 'Text')).toHaveValue('');
  await inspector(page).getByRole('button', { name: 'Back to Agent 2' }).click();
  await expect(field(page, 'Name')).toHaveValue('Agent 2');
});

test('an instruction can move between agents, project and files', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 2').click();
  await page.keyboard.press('2');
  await inspector(page).getByRole('button', { name: 'Instruction Instruction' }).click();
  await inspector(page)
    .getByRole('radio', { name: /Matching files/ })
    .check();
  await field(page, 'File pattern').fill('src/**/*.ts');
  await expect(node(page, 'Instruction')).toContainText('src/**/*.ts');
  await expect(node(page, 'Agent Agent 2, 1 attached')).toHaveCount(1);
  await inspector(page)
    .getByRole('radio', { name: /Whole project/ })
    .check();
  await expect(node(page, 'Agent Agent 2, 1 attached')).toHaveCount(0);
  await node(page, 'Instruction').click();
  await inspector(page)
    .getByRole('radio', { name: /Only agents/ })
    .check();
  await expect(node(page, 'Instruction')).toHaveCount(0);
  await expect(field(page, 'Name')).toHaveValue('Instruction');
});

test('names are checked while typing', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 2').click();
  await field(page, 'File name').fill('AGENT');
  await expect(inspector(page)).toContainText('Not saved. Another item already uses this name.');
  await field(page, 'File name').fill('a/b');
  await expect(inspector(page)).toContainText('This cannot be used as a file name.');
  await field(page, 'File name').fill('tester');
  await expect(inspector(page).getByText('Not saved')).toHaveCount(0);
  expect((await project(page)).agents.map((a: { slug: string }) => a.slug)).toEqual([
    'agent',
    'tester',
    'agent-3',
  ]);
  await page.keyboard.press('4');
  await field(page, 'Command name').fill('My Skill');
  await expect(inspector(page)).toContainText('Use only lowercase letters, numbers and hyphens.');
});

test('tools are switched in the inspector or dragged onto an agent', async ({ page }) => {
  await threeAgents(page);
  await dock(page, 'Tools').click();
  const tray = page.getByRole('dialog', { name: 'Built-in tools' });
  await expect(tray.getByText('Higher risk')).toHaveCount(2);
  const web = tray.getByText('Fetch web pages');
  await drag(page, await centre(web), await centre(node(page, 'Agent Agent 2')), () =>
    expect(page.getByText('Let Agent 2 use web')).toBeVisible(),
  );
  await expect(page.getByText('Agent 2 can use web')).toBeVisible();
  await tab(page, 'Tools');
  const search = inspector(page).getByRole('switch', { name: /Search files/ });
  await expect(inspector(page).getByRole('switch', { name: /Fetch web/ })).toBeChecked();
  await search.focus();
  await page.keyboard.press('Space');
  await expect(search).not.toBeChecked();
  expect((await project(page)).agents[1].tools).toEqual(['read', 'web']);
});

test('MCP tools are entered by name, and secrets are refused', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 3').click();
  await page.keyboard.press('5');
  await expect(node(page, 'MCP tool')).toBeFocused();
  await expect(line(page, 'Agent 3', 'MCP tool')).toHaveCount(1);
  await fill(page, { 'Tool name': 'find_issue', 'Server name': 'tracker' });
  await field(page, 'What to do with it').fill('Log in with password: hunter2abc');
  await expect(inspector(page)).toContainText('Not saved. This looks like a secret.');
  await field(page, 'What to do with it').fill('Find the issue.');
  await field(page, 'Connection').selectOption('command');
  await field(page, 'Environment, one NAME=value per line').fill('API_TOKEN=abc12345678');
  await expect(inspector(page)).toContainText('Not saved. This looks like a secret.');
  expect(await downloadText(page)).not.toContain('abc1234');
  await field(page, 'Environment, one NAME=value per line').fill(`API_TOKEN=\${API_TOKEN}`);

  await node(page, 'Agent Agent 2').click();
  await page.keyboard.press('a');
  await page.getByRole('option', { name: 'tracker' }).click();
  await tab(page, 'Tools');
  await field(page, 'Tools it may use').selectOption('some');
  await field(page, 'Tool names, one per line').fill('find_issue\nadd_comment');
  const { agents, mcpServers, flows } = await project(page);
  expect(mcpServers).toEqual([
    {
      id: expect.any(String),
      name: 'tracker',
      connection: {
        type: 'command',
        command: 'npx',
        args: [],
        env: { API_TOKEN: `\${API_TOKEN}` },
      },
    },
  ]);
  expect(agents[1].mcp).toEqual([
    { serverId: mcpServers[0].id, tools: ['find_issue', 'add_comment'] },
  ]);
  expect(flows[0].nodes.at(-1)).toMatchObject({ tool: 'find_issue', task: 'Find the issue.' });
});

test('project settings offer models and change the step fields', async ({ page }) => {
  await threeAgents(page);
  await settings(page);
  await dialog(page)
    .getByLabel('Models you can use at work, one per line')
    .fill('Model A\nModel B');
  await dialog(page)
    .getByRole('radio', { name: /Guided/ })
    .check();
  await expect(dialog(page).getByRole('radio', { name: /Coordinated/ })).toBeDisabled();
  await page.keyboard.press('Escape');
  await node(page, 'Agent Agent 2').click();
  await field(page, 'Model').selectOption('Model B');
  await tab(page, 'This step');
  await fill(page, { 'Message to send': 'Go on.', 'Closing text': 'Well done.' });
  const { agents, flows, target } = await project(page);
  expect(target.allowedModels).toEqual(['Model A', 'Model B']);
  expect(agents[1].model).toBe('Model B');
  expect(flows[0].mode).toBe('guided');
  expect(flows[0].nodes[3]).toMatchObject({ sendMessage: 'Go on.', closing: 'Well done.' });
});

test('a prompt becomes a command, and a skill can exist at work', async ({ page }) => {
  await build(page);
  await node(page, 'Prompt Summary').click();
  await inspector(page).getByRole('button', { name: 'Save as a /name command' }).click();
  await expect(inspector(page)).toContainText('You run it by typing /summary');
  await field(page, 'Description').fill('Summarizes a change.');
  await node(page, 'Agent Planner').click();
  await page.keyboard.press('a');
  await page.getByRole('option', { name: 'New skill' }).click();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Skill' }).click();
  await expect(field(page, 'Name')).toBeFocused();
  await inspector(page).getByRole('switch', { name: 'Already exists at work' }).click();
  await field(page, 'Command name').fill('company-style');
  await openExport(page);
  const { files } = await unzip(page);
  expect(Object.keys(files).filter((path) => path.includes('/skills/'))).toEqual([
    '.github/skills/summary/SKILL.md',
    '.github/skills/small-feature/SKILL.md',
  ]);
  expect(files['.github/agents/planner.agent.md']).toContain('skills:\n  - company-style');
  expect(files['AGENT-RUN-GUIDE.md']).toContain('already exist at work: `company-style`');
});

test('keys typed in a list do not reach the canvas', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 2').click();
  await field(page, 'Model').focus();
  await page.keyboard.press('a');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByPlaceholder('Attach an item')).toHaveCount(0);
  await expect(field(page, 'Name')).toHaveValue('Agent 2');
});

for (const theme of ['light', 'dark'] as const) {
  test(`editing screenshots in the ${theme} theme`, async ({ page }, info) => {
    const problems: string[] = [];
    page.on('request', (r) => {
      if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) problems.push(r.url());
    });
    page.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) problems.push(m.text());
    });
    await page.emulateMedia({ colorScheme: theme });
    const shot = async (name: string) => {
      await page.waitForTimeout(300);
      await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
    };
    await build(page);
    await shot('workflow');
    await node(page, 'Agent Planner').click();
    await page.keyboard.press('2');
    await shot('agent');
    await tab(page, 'This step');
    await shot('step');
    await tab(page, 'Tools');
    await shot('tools');
    await node(page, 'Agent Planner').getByRole('listitem').first().click();
    await shot('instruction');
    await inspector(page).getByRole('button', { name: 'Open text in the large editor' }).click();
    await expect(dialog(page).getByRole('textbox')).toBeFocused();
    await page.keyboard.type(
      '# Coding style\n\n- Use **named** exports.\nWrite `tests` for {{feature}} in {{TEST_FOLDER}}.',
    );
    await shot('editor');
    await page.keyboard.press('Escape');
    await node(page, 'Agent Builder').click();
    await page.keyboard.press('5');
    await shot('mcp');
    await dock(page, 'Tools').click();
    await shot('tray');
    await page.keyboard.press('Escape');
    await settings(page);
    await shot('settings');
    await page.keyboard.press('Escape');
    await openExport(page);
    await shot('export');
    await page.keyboard.press('Escape');
    await node(page, 'Agent Builder').click();
    await field(page, 'Role').fill('');
    await field(page, 'File name').fill('planner');
    await shot('problems');
    await openExport(page);
    await shot('export-blocked');
    expect(problems).toEqual([]);
  });
}
