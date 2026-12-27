import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';

const own = `http://localhost:${process.env.E2E_PORT ?? '4173'}/`;
/** Whether a request stays in the app. */
export const isOwn = (url: string) => [own, 'data:', 'blob:'].some((part) => url.startsWith(part));

export const nodes = (page: Page) => page.locator('.react-flow__node');
export const lines = (page: Page) => page.locator('.react-flow__edge');
export const node = (page: Page, name: string) =>
  page.locator(`.react-flow__node[aria-label^="${name}"]`);
export const line = (page: Page, from: string, to: string) =>
  page.getByRole('group', { name: `Line from ${from} to ${to}`, exact: true });
export const dock = (page: Page, name: string) =>
  page.getByRole('toolbar', { name: 'Items' }).getByRole('button', { name });
export const saved = (page: Page) =>
  expect(page.getByLabel('Save status')).toHaveAttribute('data-status', 'saved');

export async function centre(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error('Not visible');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drags with the mouse in small steps, like a person. */
export async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  beforeDrop?: () => Promise<void>,
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 8, from.y - 8, { steps: 3 });
  await page.waitForTimeout(50);
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.waitForTimeout(50);
  await beforeDrop?.();
  await page.mouse.up();
}

/** Opens the app and waits until it is drawn. A key pressed before that goes nowhere. */
export async function start(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('tablist', { name: 'View' })).toBeVisible();
}

/** Start > Agent > Agent 2 > Agent 3 > End, with everything in view. */
export async function threeAgents(page: Page) {
  await start(page);
  await expect(nodes(page)).toHaveCount(2);
  for (const name of ['Agent', 'Agent 2', 'Agent 3']) {
    await page.keyboard.press('1');
    await expect(node(page, `Agent ${name}`).first()).toBeFocused();
  }
  await expect(nodes(page)).toHaveCount(5);
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await page.waitForTimeout(300);
}

/** The project as the download button would save it. */
export async function downloadText(page: Page) {
  const waiting = page.waitForEvent('download');
  await page.locator('button[aria-haspopup="menu"]').first().click();
  await page.getByRole('menuitem', { name: 'Download project file' }).click();
  const text = readFileSync(await (await waiting).path(), 'utf8');
  // Keys pressed while the menu is still closing would go to the menu.
  await expect(page.getByRole('menu')).toHaveCount(0);
  return text;
}

export async function openFile(page: Page, text: string) {
  const waiting = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Find an item or a command').fill('Open a project file');
  await page.keyboard.press('Enter');
  await (await waiting).setFiles({
    name: 'project.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  });
}
