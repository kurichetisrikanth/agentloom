import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { downloadText, isOwn, node, nodes, openFile, saved, start } from './helpers';

const feature = readFileSync('fixtures/feature-delivery/project.json', 'utf8');
const dialog = (page: Page) => page.getByRole('dialog');
const preview = (page: Page) => dialog(page).getByRole('region', { name: 'Preview of the canvas' });
const message = (page: Page) => dialog(page).getByLabel(/Exactly this will be copied/);
const shots = process.env.SHOTS;

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function openFeature(page: Page) {
  await start(page);
  await openFile(page, feature);
  await expect(node(page, 'Agent Planner')).toBeVisible();
  await saved(page);
}
const openAi = (page: Page) => page.getByRole('button', { name: 'Edit with AI' }).click();

async function paste(page: Page, changes: unknown[], notes: string[] = []) {
  await dialog(page)
    .getByLabel(/The whole answer/)
    .fill(`Here you go:\n\`\`\`json\n${JSON.stringify({ notes, changes }, null, 2)}\n\`\`\`\nBye!`);
  await dialog(page).getByRole('button', { name: 'Show the changes' }).click();
}

const agent = (id: string, name: string, tools = ['read', 'search']) => ({
  do: 'add',
  type: 'agent',
  id,
  name,
  description: `${name} for this workflow. Use when it asks for it.`,
  role: `You are the ${name.toLowerCase()}. Read everything first.`,
  tools,
});
const step = (id: string, uses: string, after: string) => ({
  do: 'add',
  type: 'step',
  kind: 'agent',
  id,
  agent: uses,
  task: 'Do your job and report the result.',
  after,
});

test('a workflow from one sentence, then one more step of which only a part is accepted', async ({
  page,
}) => {
  await start(page);
  await page.getByRole('button', { name: 'Describe a goal' }).click();
  await dialog(page)
    .getByLabel('What should the workflow achieve?')
    .fill('Turn a bug report into a tested fix.');
  await expect(message(page)).toHaveValue(/Turn a bug report into a tested fix/);
  await dialog(page).getByRole('button', { name: 'Copy message' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await message(page).inputValue());

  await paste(page, [
    { do: 'update', type: 'workflow', set: { name: 'Fix a bug', description: 'Fixes a bug.' } },
    agent('a', 'Bug finder'),
    agent('b', 'Bug fixer', ['read', 'search', 'edit']),
    step('s1', 'a', 'start'),
    { do: 'add', type: 'step', kind: 'gate', id: 'g', name: 'Approve the cause', after: 's1' },
    step('s2', 'b', 'g'),
  ]);
  await expect(preview(page).locator('.react-flow__node')).toHaveCount(5);
  await expect(preview(page).getByText('New', { exact: true })).toHaveCount(3);
  await dialog(page).getByRole('button', { name: 'Accept 6 changes' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(5);
  await expect(node(page, 'Agent Bug fixer')).toBeVisible();
  await page.waitForTimeout(400);
  if (shots) await page.screenshot({ path: `${shots}/created.png` });

  const before = await downloadText(page);
  expect(JSON.parse(before).agents[1].tools).toEqual(['read', 'search']);
  const ids = JSON.parse(before).agents.map(({ id }: { id: string }) => id);
  await openAi(page);
  await paste(page, [
    agent('t', 'Tester'),
    step('s3', 't', 'Bug fixer'),
    { do: 'update', type: 'agent', id: ids[0], set: { role: 'You find the cause of a bug.' } },
  ]);
  await dialog(page).getByLabel('Change the role of Bug finder').uncheck();
  await dialog(page).getByRole('button', { name: 'Accept 2 changes' }).click();
  await expect(nodes(page)).toHaveCount(6);
  const after = JSON.parse(await downloadText(page));
  expect(after.agents.map(({ name }: { name: string }) => name)).toContain('Tester');
  expect(after.agents[0].role).toBe(JSON.parse(before).agents[0].role);

  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(nodes(page)).toHaveCount(5);
  expect(await downloadText(page)).toBe(before);
});

test('nothing changes without accepting', async ({ page }) => {
  await openFeature(page);
  const before = await downloadText(page);
  await openAi(page);
  await paste(page, [{ do: 'remove', type: 'step', id: 'review' }]);
  await expect(preview(page).getByText('Removed', { exact: true })).toBeVisible();
  await page.keyboard.press('1');
  await dialog(page).getByRole('button', { name: 'Back without changes' }).click();
  await expect(dialog(page).getByLabel(/The whole answer/)).toHaveValue(/remove/);
  await dialog(page).getByRole('button', { name: 'Show the changes' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  expect(await downloadText(page)).toBe(before);
  await expect(page.getByRole('button', { name: 'Undo', exact: true }).first()).toBeDisabled();
});

test('more power and weaker approvals are shown apart, and never accepted with the rest', async ({
  page,
}) => {
  await openFeature(page);
  await openAi(page);
  await paste(
    page,
    [
      agent('a', 'Security reviewer', ['read', 'execute']),
      step('s', 'a', 'implement'),
      { do: 'remove', type: 'step', id: 'approve' },
      { do: 'attach', type: 'tool', agent: 'planner', id: 'edit' },
    ],
    ['Nobody checks for security problems.'],
  );
  const risks = dialog(page).getByRole('region', { name: 'Decide these yourself' });
  await expect(risks.getByRole('checkbox')).toHaveCount(3);
  for (const box of await risks.getByRole('checkbox').all()) await expect(box).not.toBeChecked();
  await expect(risks).toContainText('Planner could edit files.');
  await expect(risks).toContainText('The approval "Approve plan" goes away.');
  if (shots) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${shots}/review-light.png` });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${shots}/review-dark.png` });
    await dialog(page).getByRole('tab', { name: 'Files' }).click();
    await page.screenshot({ path: `${shots}/files-dark.png` });
    await dialog(page).getByRole('tab', { name: 'Changes' }).click();
  }
  // Even after switching "all" off and on again.
  await dialog(page).getByLabel('All of these').click();
  await dialog(page).getByLabel('All of these').click();
  await dialog(page).getByRole('button', { name: 'Accept 2 changes' }).click();
  const project = JSON.parse(await downloadText(page));
  expect(project.agents.map(({ tools }: { tools: string[] }) => tools.join())).toEqual([
    'read,search',
    'read,search,edit,execute',
    'read,search',
    'read',
  ]);
  await expect(node(page, 'Gate Approve plan')).toBeVisible();
});

test('a damaged answer changes nothing, and gives a correction to copy', async ({ page }) => {
  await openFeature(page);
  const before = await downloadText(page);
  await openAi(page);
  const answer = dialog(page).getByLabel(/The whole answer/);
  const show = dialog(page).getByRole('button', { name: 'Show the changes' });
  await answer.fill('{"changes": [{"do": "remove", "type": "step", "id": "rev');
  await show.click();
  await expect(dialog(page).getByRole('alert')).toContainText('incomplete');
  await answer.fill('Sorry, I cannot help with that.');
  await show.click();
  await expect(dialog(page).getByRole('alert')).toContainText('no changes in this text');

  await paste(page, [{ do: 'delete everything' }, { do: 'remove', type: 'step', id: 'nothing' }]);
  const wrong = dialog(page).getByRole('region', { name: 'Could not be used' });
  await expect(wrong.getByRole('listitem')).toHaveCount(2);
  await expect(dialog(page).getByRole('button', { name: /^Accept/ })).toBeDisabled();
  await dialog(page).getByRole('button', { name: 'Copy a correction for the chat' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('There is no step "nothing"');
  await page.keyboard.press('Escape');
  expect(await downloadText(page)).toBe(before);
});

test('text from an answer is only shown, never run', async ({ page }) => {
  await openFeature(page);
  await openAi(page);
  const code = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';
  await paste(
    page,
    [{ do: 'update', type: 'agent', id: 'planner', set: { name: code, role: code } }],
    [code],
  );
  await expect(dialog(page).getByRole('region', { name: 'What the AI says' })).toContainText(code);
  await dialog(page).getByRole('tab', { name: 'Files' }).click();
  await dialog(page).getByRole('button', { name: 'Accept 1 change' }).click();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
});

test('flagged lines stay out of the message unless the user wants them', async ({ page }) => {
  await start(page);
  const secret = JSON.parse(feature);
  secret.agents[0].role = 'Plan.\nRead https://wiki.acme.internal/plans first.';
  await openFile(page, JSON.stringify(secret));
  await expect(node(page, 'Agent Planner')).toBeVisible();
  await node(page, 'Agent Reviewer').click();
  await openAi(page);
  await dialog(page).getByLabel('What should change?').fill('Add a security review.');
  await expect(dialog(page)).toContainText('Agent "Planner": looks like an internal address');
  await expect(message(page)).not.toHaveValue(/acme/);
  if (shots) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/ask-light.png` });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.screenshot({ path: `${shots}/ask-dark.png` });
  }
  await dialog(page).getByLabel('Leave these lines out').click();
  await expect(message(page)).toHaveValue(/wiki\.acme\.internal/);
  await dialog(page)
    .getByLabel(/Only the selection/)
    .check();
  await expect(message(page)).not.toHaveValue(/acme/);
  await expect(dialog(page).getByText('Some texts should perhaps not')).toHaveCount(0);
});

test('nothing leaves the browser', async ({ page }) => {
  const outside: string[] = [];
  await openFeature(page);
  page.on('request', (request) => outside.push(request.url()));
  await openAi(page);
  await dialog(page).getByText('Find gaps').click();
  await dialog(page).getByRole('button', { name: 'Copy message' }).click();
  await paste(page, [agent('a', 'Tester')], ['Nobody tests.']);
  await dialog(page).getByRole('button', { name: 'Accept 1 change' }).click();
  expect(outside.filter((url) => !isOwn(url))).toEqual([]);
});

test('with a sub-flow open, the changes go into the sub-flow', async ({ page }) => {
  await openFeature(page);
  await page.keyboard.press('9');
  await page.keyboard.press('o');
  await expect(nodes(page)).toHaveCount(2);
  const main = JSON.parse(await downloadText(page)).flows[0];
  await openAi(page);
  await paste(page, [agent('a', 'Helper'), step('s', 'a', 'start')]);
  await dialog(page).getByRole('button', { name: 'Accept 2 changes' }).click();
  await expect(node(page, 'Agent Helper')).toBeVisible();
  await expect(nodes(page)).toHaveCount(3);
  const project = JSON.parse(await downloadText(page));
  expect(project.flows[0]).toEqual(main);
  expect(project.flows[1].nodes).toHaveLength(3);
});
