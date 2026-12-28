import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import {
  centre,
  dock,
  downloadText,
  drag,
  line,
  node,
  openFile,
  start,
  threeAgents,
} from './helpers';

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
  await start(page);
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
    await start(page);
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

test('G puts a gate on a line, and Strict offers to switch to Guided', async ({ page }) => {
  await threeAgents(page);
  await line(page, 'Agent 2', 'Agent 3').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('g');
  const gate = node(page, 'Gate Approve result');
  await expect(gate).toBeFocused();
  await expect(gate).toContainText('Ask');
  await expect(line(page, 'Approve result', 'Agent 3, Approved')).toHaveCount(1);
  await expect(line(page, 'Approve result', 'Agent 2, Rejected')).toHaveCount(1);
  await field(page, 'Checklist, one item per line').fill('It works\nIt is small');
  await inspector(page)
    .getByRole('radio', { name: /Strict/ })
    .click();
  await expect(gate).toContainText('Ask');
  await inspector(page).getByRole('button', { name: 'Switch to Guided' }).click();
  await expect(gate).toContainText('Strict');
  const { mode, nodes } = await flow(page);
  expect(mode).toBe('guided');
  expect(nodes.at(-1)).toMatchObject({ checklist: ['It works', 'It is small'] });
  // Both changes are one undo step.
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  expect((await flow(page)).mode).toBe('command');
  await expect(gate).toContainText('Ask');
});

test('settings explain a Strict gate that does not fit the run mode', async ({ page }) => {
  await start(page);
  await openFile(page, fixture('feature-delivery'));
  await expect(node(page, 'Gate')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Find an item or a command').fill('Project settings');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: /Coordinated/ }).check();
  await expect(dialog.getByRole('alert')).toContainText('works only in Guided');
  await dialog.getByRole('button', { name: 'Use Ask gates' }).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(node(page, 'Gate')).toContainText('Ask');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('feature-delivery-coordinator.agent.md');
});

test('an unsafe agent before a Strict gate blocks export', async ({ page }) => {
  await start(page);
  await openFile(page, fixture('feature-delivery'));
  await node(page, 'Agent Planner').click();
  await inspector(page).getByRole('tab', { name: 'Tools' }).click();
  await inspector(page)
    .getByRole('switch', { name: /Create and change/ })
    .click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'Agent "Planner" comes before the Strict gate "Approve plan" but has edit.',
  );
  await expect(page.getByRole('button', { name: 'Download ZIP' })).toBeDisabled();
});

for (const theme of ['light', 'dark'] as const) {
  test(`gate screenshots in the ${theme} theme`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: theme });
    const shot = async (name: string) => {
      await page.waitForTimeout(350);
      await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
    };
    await start(page);
    await openFile(page, fixture('feature-delivery'));
    await node(page, 'Gate').click();
    await page.keyboard.press('f');
    await shot('strict');
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByPlaceholder('Find an item or a command').fill('Project settings');
    await page.keyboard.press('Enter');
    await page
      .getByRole('dialog')
      .getByRole('radio', { name: /One command/ })
      .check();
    await shot('settings');
    await page.getByRole('dialog').getByRole('button', { name: 'Use Ask gates' }).click();
    await page.keyboard.press('Escape');
    await inspector(page)
      .getByRole('radio', { name: /Strict/ })
      .click();
    await shot('offer');
  });
}

test('long texts stay inside gates, decisions and questions at every zoom', async ({
  page,
}, info) => {
  const long = 'Does the implementation explain every requirement and symptom that was reported?';
  const swap = (name: string, texts: string[]) =>
    texts.reduce((text, old) => text.replaceAll(`"${old}"`, `"${long}"`), fixture(name));
  const files = [
    { text: swap('feature-delivery', ['Approve plan']), kinds: ['Gate'] },
    {
      text: swap('triage-bug', ['Was the cause found?', 'What would you like next?', 'Yes']),
      kinds: ['Decision', 'Ask user'],
    },
  ];
  const levels = ['far', 'middle', 'near'];
  const zoomTo = async (level: string) => {
    for (let i = 0; i < 12; i++) {
      const now = (await page.locator('[data-zoom]').getAttribute('data-zoom')) ?? '';
      if (now === level) return;
      const name = levels.indexOf(now) < levels.indexOf(level) ? 'Zoom in' : 'Zoom out';
      await page.getByRole('button', { name }).click();
      // The zoom glides to its new value.
      await page.waitForTimeout(250);
    }
    throw new Error(`Never reached the zoom level "${level}"`);
  };
  await start(page);
  for (const { text, kinds } of files) {
    await openFile(page, text);
    for (const kind of kinds) {
      const card = node(page, kind).locator('.al-node');
      await expect(card).toContainText(long);
      for (const level of levels) {
        await zoomTo(level);
        const outside = await card.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return [...element.querySelectorAll('.al-title, li, li > span, .al-strength, .al-mark')]
            .filter((part) => {
              const { left, right, top, bottom } = part.getBoundingClientRect();
              return left < box.left || right > box.right || top < box.top || bottom > box.bottom;
            })
            .map((part) => part.className || part.tagName);
        });
        expect(outside, `${kind}, ${level}`).toEqual([]);
        await page.screenshot({ path: info.outputPath(`${kind}-${level}.png`) });
      }
    }
  }
});

test('the focus outline of a gate follows its card, not its beams', async ({ page }, info) => {
  await start(page);
  await openFile(page, fixture('feature-delivery'));
  const gate = node(page, 'Gate');
  await expect(gate).toBeVisible();
  // The command menu gives the focus back when it closes.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await node(page, 'Agent Planner').click();
  await page.keyboard.press('ArrowRight');
  await expect(gate).toBeFocused();
  await expect(gate).toHaveCSS('outline-style', 'none');
  await expect(gate.locator('.al-gate')).toHaveCSS('outline-style', 'solid');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(250);
    await page.screenshot({
      path: info.outputPath(`gate-focus-${colorScheme}.png`),
      clip: { x: 560, y: 230, width: 620, height: 440 },
    });
  }
});
