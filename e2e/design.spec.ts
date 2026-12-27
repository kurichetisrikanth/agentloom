import { expect, test } from '@playwright/test';

for (const theme of ['light', 'dark'] as const) {
  test(`shows every direction in the ${theme} theme`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: theme });
    const outside: string[] = [];
    page.on('request', (r) => {
      if (!/^(http:\/\/localhost:4173|data:)/.test(r.url())) outside.push(r.url());
    });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.scene')).toHaveCount(6);
    for (const id of ['clear', 'bento', 'current', 'schematic', 'thread', 'signal']) {
      const scene = page.locator(`#${id} .scene-box`);
      await scene.scrollIntoViewIfNeeded();
      await scene.screenshot({ path: info.outputPath(`${id}-${theme}.png`) });
    }
    expect(outside).toEqual([]);
  });
}

test('the theme button switches the theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Show dark theme' }).click();
  await expect(page.locator('.compare')).toHaveAttribute('data-theme', 'dark');
});
