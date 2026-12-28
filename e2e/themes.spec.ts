import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { node, openFile, start } from './helpers';

const project = readFileSync('fixtures/feature-delivery/project.json', 'utf8');

for (const palette of ['clear', 'paper', 'midnight', 'contrast']) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${palette} ${theme} covers the canvas, menu and overview, but not saved pages`, async ({
      page,
    }, info) => {
      await page.emulateMedia({ colorScheme: theme });
      await start(page);
      await page.evaluate((name) => {
        const panels = {
          library: { open: true, docked: false },
          inspector: { open: true, docked: false },
        };
        const state = { theme: 'system', palette: name, ...panels };
        localStorage.setItem('agentloom-ui', JSON.stringify({ state, version: 0 }));
      }, palette);
      await page.reload();
      await expect(page.getByRole('tablist', { name: 'View' })).toBeVisible();
      const shot = async (name: string) => {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        await page.screenshot({ path: info.outputPath(`${name}-${palette}-${theme}.png`) });
      };
      await openFile(page, project);
      await node(page, 'Agent Planner').click();
      await shot('canvas');
      await page.locator('button[aria-haspopup="menu"]').first().click();
      await shot('menu');
      await page.keyboard.press('Escape');

      await page.getByRole('tab', { name: 'overview' }).click();
      const frame = page.frameLocator('iframe[title^="Overview of"]');
      await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
      const background = await page
        .locator('body')
        .evaluate((body) => getComputedStyle(body).backgroundColor);
      await expect(frame.locator('body')).toHaveCSS('background-color', background);
      await shot('overview');
      await frame.getByRole('table').scrollIntoViewIfNeeded();
      await shot('overview-table');
      await page.getByRole('tab', { name: 'files' }).click();
      await shot('files');
      await page.getByRole('tab', { name: 'overview' }).click();
      await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();

      await page.goto('/#/components');
      await expect(page.getByRole('heading', { name: 'Node gallery' })).toBeVisible();
      await shot('gallery');
      await page.goto('/#/');
      await page.getByRole('tab', { name: 'overview' }).click();
      await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();

      const waiting = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Web page', exact: true }).click();
      await page.goto('about:blank');
      await page.setContent(readFileSync(await (await waiting).path(), 'utf8'));
      const clear = theme === 'light' ? 'rgb(243, 244, 246)' : 'rgb(16, 17, 20)';
      await expect(page.locator('body')).toHaveCSS('background-color', clear);
    });
  }
}
