import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { dock, node, nodes, openFile, start } from './helpers';

const project = readFileSync('fixtures/feature-delivery/project.json', 'utf8');
const tools = (page: Page) => page.getByRole('toolbar', { name: 'Items' });
const inspector = (page: Page) => page.locator('#inspector');

async function choose(page: Page, name: string) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Find an item or a command').fill(`${name} design`);
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-design', name.toLowerCase());
}

test('a design is chosen by mouse or keyboard, keeps the canvas, and is remembered', async ({
  page,
}) => {
  await start(page);
  await page.keyboard.press('1');
  await expect(nodes(page)).toHaveCount(3);
  await page.locator('.react-flow').evaluate((canvas) => canvas.setAttribute('data-same', ''));
  await page.locator('button[aria-haspopup="menu"]').first().click();
  await expect(page.getByRole('menuitemradio', { name: 'Soft' })).toBeChecked();
  await page.getByRole('menuitemradio', { name: 'Compact' }).click();
  await expect(tools(page)).toHaveAttribute('aria-orientation', 'vertical');
  await expect(page.locator('.react-flow[data-same]')).toBeVisible();
  await expect(node(page, 'Agent Agent')).toHaveAttribute('class', /selected/);
  await page.reload();
  await expect(tools(page)).toHaveAttribute('aria-orientation', 'vertical');
  await choose(page, 'Soft');
  await expect(tools(page)).toHaveAttribute('aria-orientation', 'horizontal');
});

test('Compact docks its panels and tools beside the canvas', async ({ page }) => {
  await start(page);
  await choose(page, 'Compact');
  await dock(page, 'Agent').click();
  await expect(inspector(page)).toHaveAttribute('data-docked', 'true');
  await expect(page.getByRole('button', { name: 'Float inspector' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  const box = async (selector: string) => {
    const found = await page.locator(selector).boundingBox();
    if (!found) throw new Error(`${selector} is not visible`);
    return found;
  };
  const [rail, library, canvas, right] = [
    await box('[role="toolbar"][aria-label="Items"]'),
    await box('#library'),
    await box('.react-flow'),
    await box('#inspector'),
  ];
  expect(rail.x + rail.width).toBeLessThanOrEqual(library.x);
  expect(library.x + library.width).toBeLessThanOrEqual(canvas.x);
  expect(canvas.x + canvas.width).toBeLessThanOrEqual(right.x);
  // Too narrow for that, so the panels float and the canvas keeps its room.
  await page.setViewportSize({ width: 800, height: 700 });
  await expect(inspector(page)).toHaveAttribute('data-docked', 'false');
  // The choice for Soft stays as it was.
  await page.setViewportSize({ width: 1440, height: 900 });
  await choose(page, 'Soft');
  await expect(inspector(page)).toHaveAttribute('data-docked', 'false');
});

test('every tool in Compact can be reached in a low window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await start(page);
  await choose(page, 'Compact');
  await tools(page).getByRole('button', { name: 'Tools' }).click();
  await expect(page.getByRole('dialog', { name: 'Built-in tools' })).toBeInViewport({ ratio: 1 });
});

test('Glass names a tool when it is used, and blurs panels but never nodes', async ({ page }) => {
  await start(page);
  await choose(page, 'Glass');
  const name = dock(page, 'Skill').locator('.al-tool-label');
  await expect(name).toHaveCSS('opacity', '0');
  await dock(page, 'Skill').hover();
  await expect(name).toHaveCSS('opacity', '1');
  await page.mouse.move(5, 400);
  await expect(name).toHaveCSS('opacity', '0');
  await dock(page, 'Prompt').focus();
  await page.keyboard.press('Tab');
  await expect(name).toHaveCSS('opacity', '1');
  await dock(page, 'Agent').click();
  await expect(inspector(page)).toHaveCSS('backdrop-filter', /blur/);
  await expect(page.locator('.al-agent')).toHaveCSS('backdrop-filter', 'none');
  await page.locator('html').evaluate((html) => {
    html.dataset.palette = 'contrast';
  });
  await expect(inspector(page)).toHaveCSS('backdrop-filter', 'none');
});

test('Bento gives every part a tile, and fills cards with their colour', async ({ page }) => {
  await start(page);
  await choose(page, 'Bento');
  await dock(page, 'Agent').click();
  const box = async (selector: string) => {
    const found = await page.locator(selector).boundingBox();
    if (!found) throw new Error(`${selector} is not visible`);
    return found;
  };
  const [bar, canvas, right, tiles] = [
    await box('.al-bar'),
    await box('.react-flow'),
    await box('#inspector'),
    await box('[role="toolbar"][aria-label="Items"]'),
  ];
  expect(bar.y + bar.height).toBeLessThan(canvas.y);
  expect(canvas.x + canvas.width).toBeLessThan(right.x);
  expect(canvas.y + canvas.height).toBeLessThan(tiles.y);
  const fill = (selector: string) =>
    page.locator(selector).evaluate((card) => getComputedStyle(card).backgroundColor);
  expect(await fill('.al-agent')).not.toBe(await fill('#inspector'));
  // Focus mode is the canvas alone, without the space around it.
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+\\');
  await expect(tools(page)).toHaveCount(0);
  expect(await box('.react-flow')).toEqual({ x: 0, y: 0, width: 1440, height: 900 });
});

for (const [design, theme] of ['Compact', 'Glass', 'Bento'].flatMap(
  (name) =>
    [
      [name, 'light'],
      [name, 'dark'],
    ] as [string, 'light' | 'dark'][],
)) {
  test(`${design} screenshots in the ${theme} theme`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: theme });
    await start(page);
    await choose(page, design);
    const shot = async (name: string) => {
      await page.waitForTimeout(300);
      await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
    };
    await openFile(page, project);
    await node(page, 'Agent Planner').click();
    await page.keyboard.press('f');
    await shot('canvas');
    await dock(page, 'Skill').hover();
    await shot('dock');
    await page.getByRole('button', { name: 'Library', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.locator('button[aria-haspopup="menu"]').first().click();
    await shot('menu');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await shot('export');
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'files' }).click();
    await shot('files');
    await page.getByRole('tab', { name: 'overview' }).click();
    await shot('overview');
    await page.getByRole('tab', { name: 'design' }).click();
    await page.getByRole('button', { name: 'Walk through' }).click();
    await shot('walk');
    await page.getByRole('button', { name: 'Leave walkthrough' }).click();
    await choose(page, design);
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByPlaceholder('Find an item or a command').fill('High contrast');
    await page.keyboard.press('Enter');
    await shot('contrast');
    await page.setViewportSize({ width: 480, height: 800 });
    await shot('narrow');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#/components');
    await shot('gallery');
  });
}
