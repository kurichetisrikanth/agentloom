import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { centre, dock, downloadText, drag, line, node, openFile, threeAgents } from './helpers';

const fixture = (name: string) => readFileSync(`fixtures/${name}/project.json`, 'utf8');
const inspector = (page: Page) => page.locator('#inspector');
const field = (page: Page, label: string) => inspector(page).getByLabel(label, { exact: true });
const branch = (page: Page, name: string) => inspector(page).getByRole('group', { name });
const out = (page: Page, step: string, name: string) =>
  node(page, step).getByRole('listitem').filter({ hasText: name }).locator('.react-flow__handle');
const flow = async (page: Page) => JSON.parse(await downloadText(page)).flows[0];

test('a decision is dropped on a line and its branches are dragged', async ({ page }) => {
  await threeAgents(page);
  await drag(
    page,
    await centre(dock(page, 'Decision')),
    await centre(line(page, 'Agent 2', 'Agent 3')),
    () => expect(page.getByText('Insert the decision here')).toBeVisible(),
  );
  await expect(node(page, 'Decision')).toBeFocused();
  const question = 'Is the result good enough?';
  await expect(line(page, question, 'Agent 3, Yes')).toHaveCount(1);
  await page.keyboard.press('f');
  await page.waitForTimeout(300);
  await drag(
    page,
    await centre(out(page, 'Decision', 'Otherwise')),
    await centre(node(page, 'Agent Agent').first()),
  );
  await expect(page.getByText('limited to 3 attempts')).toBeVisible();
  await expect(line(page, question, 'Agent, Otherwise')).toHaveCount(1);
  await expect(page.getByText('up to 3×')).toBeVisible();
  await field(page, 'Attempts allowed').fill('99');
  await expect(inspector(page)).toContainText('Not saved. Write 1 to 20.');
  await field(page, 'Attempts allowed').fill('2');
  const { edges } = await flow(page);
  expect(edges.at(-1)).toMatchObject({ otherwise: true, maxAttempts: 2 });
});

test('branches are edited in the inspector, without a mouse', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 3').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('7');
  await expect(node(page, 'Ask user')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(field(page, 'Question')).toBeFocused();
  await field(page, 'Question').fill('Ship it?');
  await inspector(page).getByRole('button', { name: 'Add a choice' }).press('Enter');
  await branch(page, 'Choice Choice 3').getByLabel('Name').fill('Try again');
  await branch(page, 'Choice Try again').getByLabel('Leads to').selectOption('Agent Agent 2');
  await expect(line(page, 'Ship it?', 'Agent 2, Try again')).toHaveCount(1);
  await inspector(page).getByRole('button', { name: 'Add a choice' }).click();
  await expect(inspector(page).getByRole('button', { name: 'Add a choice' })).toHaveCount(0);
  await inspector(page).getByRole('button', { name: 'Remove Choice 4' }).click();
  // The connect menu lists every choice.
  await node(page, 'Ask user').focus();
  await page.keyboard.press('c');
  await expect(page.getByText('Stop: connect to')).toBeVisible();
  await page.keyboard.press('Escape');
  const { edges } = await flow(page);
  expect(edges.filter((e: { label?: string }) => e.label).map((e: object) => e)).toMatchObject([
    { label: 'Continue', to: 'end' },
    { label: 'Stop', to: 'end' },
    { label: 'Try again', maxAttempts: 3 },
  ]);
});

test('a branch without a line stays, and blocks export', async ({ page }) => {
  await page.goto('/');
  await openFile(page, fixture('triage-bug'));
  await line(page, 'Was the cause found?', 'Questions, Otherwise').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  const row = node(page, 'Decision').getByRole('listitem').filter({ hasText: 'Otherwise' });
  await expect(row).toHaveAttribute('data-open', 'true');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('"Otherwise" of "Was the cause found?"');
  await expect(page.getByRole('button', { name: 'Download ZIP' })).toBeDisabled();
});

for (const theme of ['light', 'dark'] as const) {
  test(`branch screenshots in the ${theme} theme`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: theme });
    const shot = async (name: string) => {
      await page.waitForTimeout(350);
      await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
    };
    await page.goto('/');
    await openFile(page, fixture('triage-bug'));
    await node(page, 'Decision').click();
    await shot('decision');
    await branch(page, 'Branch Otherwise')
      .getByLabel('Leads to')
      .selectOption('Agent Investigator');
    await shot('loop');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+L');
    await page.waitForTimeout(700);
    await node(page, 'Ask user').click();
    await page.keyboard.press('Shift+L');
    await shot('tidy');
  });
}
