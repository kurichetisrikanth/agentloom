import { expect, type Page, test } from '@playwright/test';
import {
  centre,
  dock,
  downloadText,
  drag,
  line,
  lines,
  node,
  nodes,
  openFile,
  threeAgents,
} from './helpers';

const inspector = (page: Page) => page.locator('#inspector');
const field = (page: Page, label: string) => inspector(page).getByLabel(label, { exact: true });
const breadcrumb = (page: Page) => page.getByRole('navigation', { name: 'Breadcrumb' });
const project = async (page: Page) => JSON.parse(await downloadText(page));
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Selection' });
const theme = (page: Page, colorScheme: 'light' | 'dark') => page.emulateMedia({ colorScheme });

test('a sub-flow is added, opened, filled and left with the keyboard', async ({ page }, info) => {
  await threeAgents(page);
  await line(page, 'Agent', 'Agent 2').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('9');
  await expect(node(page, 'Sub-flow Sub-flow, 0 steps')).toBeFocused();
  await page.keyboard.press('o');
  await expect(breadcrumb(page)).toContainText('Untitled project');
  await expect(node(page, 'Start')).toBeFocused();
  await expect(nodes(page)).toHaveCount(2);
  await field(page, 'Name').fill('Review');
  await field(page, 'Description').fill('Checks the change.');
  await field(page, 'Description').press('Escape');
  await node(page, 'Start').focus();
  await page.keyboard.press('3');
  await page.keyboard.press('8');
  await expect(nodes(page)).toHaveCount(4);

  await page.keyboard.press('9');
  await expect(page.getByText('A sub-flow cannot contain another sub-flow.')).toBeVisible();
  await inspector(page)
    .getByRole('radio', { name: /Strict/ })
    .click();
  await expect(inspector(page).getByRole('alert')).toContainText('cannot contain a Strict gate');
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('inside-light.png') });
  await theme(page, 'dark');
  await page.screenshot({ path: info.outputPath('inside-dark.png') });

  await node(page, 'Start').focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(breadcrumb(page)).toHaveCount(0);
  await expect(node(page, 'Sub-flow Review, 2 steps')).toBeFocused();
  await expect(nodes(page)).toHaveCount(6);
  const { flows } = await project(page);
  expect(flows.map((flow: { name: string }) => flow.name)).toEqual(['Untitled project', 'Review']);
  expect(flows[1].nodes).toHaveLength(4);
});

test('undo shows the workflow it changes', async ({ page }) => {
  await threeAgents(page);
  await page.keyboard.press('9');
  await node(page, 'Sub-flow').dblclick();
  await expect(breadcrumb(page)).toBeVisible();
  await page.keyboard.press('3');
  await expect(nodes(page)).toHaveCount(3);
  await breadcrumb(page).getByRole('button', { name: 'Untitled project' }).click();
  await expect(node(page, 'Sub-flow Sub-flow, 1 step')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(breadcrumb(page)).toBeVisible();
  await expect(nodes(page)).toHaveCount(2);
  // Undoing the sub-flow itself closes it.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(breadcrumb(page)).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(5);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(node(page, 'Sub-flow')).toHaveCount(1);
});

test('a sub-flow is reused and deleted from the library', async ({ page }) => {
  await threeAgents(page);
  await page.keyboard.press('9');
  await page.getByRole('button', { name: 'Library' }).click();
  const library = page.locator('#library');
  await library.getByRole('button', { name: /^Sub-flow In 1 step/ }).click();
  await expect(node(page, 'Sub-flow')).toHaveCount(2);
  await expect(library).toContainText('In 2 steps');
  expect((await project(page)).flows).toHaveLength(2);
  await library.getByRole('button', { name: 'Delete Sub-flow' }).click();
  await expect(node(page, 'Sub-flow')).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(5);
});

test('a problem in a sub-flow leads to its step', async ({ page }) => {
  await threeAgents(page);
  await page.keyboard.press('9');
  await page.keyboard.press('o');
  await page.keyboard.press('3');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Export' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /"Prompt" has no text yet/ })
    .click();
  await expect(breadcrumb(page)).toBeVisible();
  await expect(node(page, 'Prompt Prompt')).toBeFocused();
});

test('steps are grouped, moved together, collapsed and ungrouped', async ({ page }, info) => {
  await threeAgents(page);
  await node(page, 'Agent Agent,').or(node(page, 'Agent Agent')).first().click();
  await node(page, 'Agent Agent 2').click({ modifiers: ['ControlOrMeta'] });
  await bar(page).getByRole('button', { name: 'Group' }).click();
  await expect(node(page, 'Group Group, 2 steps')).toBeFocused();
  await field(page, 'Title').fill('Planning');
  await page.screenshot({ path: info.outputPath('group-light.png') });
  await theme(page, 'dark');
  await page.screenshot({ path: info.outputPath('group-dark.png') });
  await theme(page, 'light');

  // Dragging the area moves the steps, and only them.
  const group = node(page, 'Group Planning');
  const box = async (name: string) => {
    const found = await node(page, name).first().boundingBox();
    if (!found) throw new Error('Not visible');
    return found;
  };
  const before = [await box('Agent Agent'), await box('Agent Agent 2'), await box('Agent Agent 3')];
  const frame = await box('Group Planning');
  const from = { x: frame.x + 8, y: frame.y + 8 };
  await drag(page, from, { x: from.x + 40, y: from.y + 90 });
  const after = [await box('Agent Agent'), await box('Agent Agent 2'), await box('Agent Agent 3')];
  const moved = after.map(({ x, y }, i) => [x - (before[i]?.x ?? 0), y - (before[i]?.y ?? 0)]);
  expect(moved[0]?.[1]).toBeGreaterThan(70);
  expect(moved[1]?.[0]).toBeCloseTo(moved[0]?.[0] ?? 0, 0);
  expect(moved[1]?.[1]).toBeCloseTo(moved[0]?.[1] ?? 0, 0);
  expect(moved[2]).toEqual([0, 0]);

  await group.focus();
  await page.keyboard.press('o');
  await expect(nodes(page)).toHaveCount(4);
  await expect(lines(page)).toHaveCount(3);
  await expect(line(page, 'Planning', 'Agent 3')).toHaveCount(1);
  await expect(group).toBeFocused();
  await page.screenshot({ path: info.outputPath('collapsed-light.png') });
  await theme(page, 'dark');
  await page.screenshot({ path: info.outputPath('collapsed-dark.png') });
  await page.keyboard.press('ArrowRight');
  await expect(node(page, 'Agent Agent 3')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(group).toBeFocused();

  // It stays after a reload, and everything can be undone.
  expect((await project(page)).flows[0].groups).toEqual([
    expect.objectContaining({ title: 'Planning', collapsed: true }),
  ]);
  await group.focus();
  await page.keyboard.press('ControlOrMeta+Shift+g');
  await expect(nodes(page)).toHaveCount(5);
  await expect(page.getByText('Ungrouped. The steps stay.')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(nodes(page)).toHaveCount(4);
});

test('the menu of a group works with the mouse', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent').first().click();
  await node(page, 'Agent Agent 2').click({ modifiers: ['ControlOrMeta'] });
  await bar(page).getByRole('button', { name: 'Group' }).click();
  const press = (name: string) => bar(page).getByRole('button', { name, exact: true }).click();

  await press('Collapse');
  await expect(nodes(page)).toHaveCount(4);
  await press('Expand');
  await expect(nodes(page)).toHaveCount(6);
  await press('Duplicate');
  await expect(node(page, 'Group ')).toHaveCount(2);
  await expect(nodes(page)).toHaveCount(9);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(nodes(page)).toHaveCount(6);
  // The edge of the frame, where no step is in the way.
  await node(page, 'Group ').click({ position: { x: 8, y: 8 } });
  await press('Ungroup');
  await expect(node(page, 'Group ')).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(5);
});

test('a dropped step joins the group it is dropped in, and tidy keeps others out', async ({
  page,
}, info) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 2').click();
  await page.keyboard.press('ControlOrMeta+g');
  const frame = await node(page, 'Group Group').boundingBox();
  if (!frame) throw new Error('No frame');
  await drag(page, await centre(dock(page, 'Prompt')), { x: frame.x + 10, y: frame.y + 10 });
  await expect(node(page, 'Group Group, 2 steps')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+L');
  await page.waitForTimeout(600);
  await page.screenshot({ path: info.outputPath('tidy-light.png') });
  const area = await node(page, 'Group Group').boundingBox();
  if (!area) throw new Error('No frame');
  for (const [name, side] of [
    ['Agent Agent', 'left'],
    ['Agent Agent 3', 'right'],
  ] as const) {
    const box = await node(page, name).first().boundingBox();
    if (!box) throw new Error('Not visible');
    if (side === 'left') expect(box.x + box.width).toBeLessThan(area.x);
    else expect(box.x).toBeGreaterThan(area.x + area.width);
  }
});

test('a file with a group and a sub-flow opens as it was saved', async ({ page }) => {
  await threeAgents(page);
  await page.keyboard.press('9');
  await page.keyboard.press('ControlOrMeta+g');
  await expect(node(page, 'Group Group, 1 step')).toBeFocused();
  const text = await downloadText(page);
  await page.keyboard.press('ControlOrMeta+z');
  await openFile(page, text);
  await page.getByRole('button', { name: 'Keep both' }).click();
  await expect(node(page, 'Group Group, 1 step')).toHaveCount(1);
  await expect(node(page, 'Sub-flow')).toHaveCount(1);
});
