import { expect, type Page, test } from '@playwright/test';
import { isOwn, start } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
});
const library = (page: Page) => page.getByRole('complementary', { name: 'Library' });
const openLibrary = (page: Page) => page.getByRole('button', { name: 'Library', exact: true });

test('panels open, dock, close and remember their state', async ({ page }) => {
  await start(page);
  await openLibrary(page).click();
  await expect(library(page)).toHaveAttribute('data-docked', 'false');
  await page.getByRole('button', { name: 'Dock library' }).click();
  await expect(library(page)).toHaveAttribute('data-docked', 'true');
  await page.reload();
  await expect(library(page)).toHaveAttribute('data-docked', 'true');
  await page.getByRole('button', { name: 'Close library' }).click();
  await expect(library(page)).toHaveCount(0);
  await expect(openLibrary(page)).toBeFocused();
  await page.reload();
  await expect(openLibrary(page)).toBeVisible();
  await expect(library(page)).toHaveCount(0);
});

test('typing in a field does not trigger shortcuts', async ({ page }) => {
  await start(page);
  await openLibrary(page).click();
  await page.getByRole('searchbox').press('1');
  await expect(page.getByRole('searchbox')).toHaveValue('1');
  await expect(page.locator('.react-flow__node')).toHaveCount(2);
});

test('command menu switches theme, and the choice is remembered', async ({ page }) => {
  await start(page);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Find an item or a command').fill('dark');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a colour theme is chosen by mouse or keyboard, and stays with light and dark', async ({
  page,
}, info) => {
  await start(page);
  const html = page.locator('html');
  const menu = page.getByRole('button', { name: 'Untitled project' });
  await menu.click();
  await expect(page.getByRole('menuitemradio', { name: 'Clear' })).toBeChecked();
  await page.waitForTimeout(250);
  await page.screenshot({ path: info.outputPath('menu.png') });
  await page.getByRole('menuitemradio', { name: 'Paper' }).click();
  await expect(html).toHaveAttribute('data-palette', 'paper');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 242, 236)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(21, 19, 17)');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Find an item or a command').fill('midnight');
  await page.keyboard.press('Enter');
  await expect(html).toHaveAttribute('data-palette', 'midnight');
  await page.reload();
  await expect(html).toHaveAttribute('data-palette', 'midnight');
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test('focus mode hides everything but the canvas, and Escape leaves it', async ({ page }) => {
  await start(page);
  await page.keyboard.press('ControlOrMeta+\\');
  await expect(page.getByRole('toolbar', { name: 'Items' })).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('toolbar', { name: 'Items' })).toBeVisible();
});

test('views switch and zoom works', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByRole('group', { name: 'Zoom' }).locator('output')).toHaveText('120%');
  await page.getByRole('tab', { name: 'files' }).click();
  await expect(page.getByText('No files yet')).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Items' })).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`screenshots in the ${theme} theme, with no outside requests`, async ({ page }, info) => {
    const problems: string[] = [];
    page.on('request', (r) => {
      if (!isOwn(r.url())) problems.push(r.url());
    });
    page.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) problems.push(m.text());
    });
    await page.emulateMedia({ colorScheme: theme });
    const shot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
    };
    await start(page);
    await shot('empty');
    await openLibrary(page).click();
    await page.keyboard.press('1');
    await page.keyboard.press('2');
    await page.keyboard.press('1');
    await shot('panels');
    await page.keyboard.press('a');
    await shot('picker');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+?');
    await shot('shortcuts');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Dock library' }).click();
    await page.getByRole('button', { name: 'Dock inspector' }).click();
    await shot('docked');
    await page.keyboard.press('ControlOrMeta+k');
    await shot('commands');
    await page.setViewportSize({ width: 2060, height: 2420 });
    await page.goto('/#/components');
    await page.reload();
    await expect(page.getByRole('row')).toHaveCount(15);
    await shot('gallery');
    expect(problems).toEqual([]);
  });
}
