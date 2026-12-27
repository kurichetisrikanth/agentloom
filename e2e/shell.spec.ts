import { expect, type Page, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
});
const library = (page: Page) => page.getByRole('complementary', { name: 'Library' });
const openLibrary = (page: Page) => page.getByRole('button', { name: 'Library', exact: true });

test('panels open, dock, close and remember their state', async ({ page }) => {
  await page.goto('/');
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

test('number keys and dock clicks describe an item', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('8');
  await expect(page.getByRole('complementary', { name: 'Gate' })).toBeVisible();
  await page.getByRole('button', { name: 'Skill' }).click();
  await expect(page.getByRole('complementary', { name: 'Skill' })).toBeVisible();
});

test('typing in a field does not trigger shortcuts', async ({ page }) => {
  await page.goto('/');
  await openLibrary(page).click();
  await page.getByRole('searchbox').press('1');
  await expect(page.getByRole('searchbox')).toHaveValue('1');
  await expect(page.getByRole('complementary', { name: 'Agent' })).toHaveCount(0);
});

test('command menu switches theme, and the choice is remembered', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Find an item or a command').fill('dark');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('focus mode hides everything but the canvas, and Escape leaves it', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ControlOrMeta+\\');
  await expect(page.getByRole('toolbar', { name: 'Items' })).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('toolbar', { name: 'Items' })).toBeVisible();
});

test('views switch and zoom works', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.locator('output')).toHaveText('120%');
  await page.getByRole('tab', { name: 'files' }).click();
  await expect(page.getByText('No files yet')).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Items' })).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`screenshots in the ${theme} theme, with no outside requests`, async ({ page }, info) => {
    const problems: string[] = [];
    page.on('request', (r) => {
      if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) problems.push(r.url());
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
    await page.goto('/');
    await shot('empty');
    await openLibrary(page).click();
    await page.keyboard.press('1');
    await shot('panels');
    await page.getByRole('button', { name: 'Dock library' }).click();
    await page.getByRole('button', { name: 'Dock inspector' }).click();
    await shot('docked');
    await page.keyboard.press('ControlOrMeta+k');
    await shot('commands');
    await page.setViewportSize({ width: 2060, height: 2420 });
    await page.goto('/#/components');
    await page.reload();
    await expect(page.getByRole('row')).toHaveCount(14);
    await shot('gallery');
    expect(problems).toEqual([]);
  });
}
