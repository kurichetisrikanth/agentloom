import { readFileSync, writeFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { downloadText, node, nodes, openFile, start } from './helpers';

const fixture = (name: string) => readFileSync(`fixtures/${name}/project.json`, 'utf8');
type Json = ReturnType<typeof JSON.parse>;
const changed = (name: string, change: (project: Json) => void) => {
  const project = JSON.parse(fixture(name));
  change(project);
  return JSON.stringify(project);
};
const panel = (page: Page) => page.getByRole('complementary', { name: 'Walkthrough' });
const title = (page: Page) => panel(page).getByRole('heading', { level: 3 });
const press = (page: Page, name: string | RegExp) =>
  panel(page).getByRole('button', { name }).click();
const look = (page: Page, name: string) => node(page, name).locator('.al-node');

async function open(page: Page, text: string) {
  await start(page);
  await openFile(page, text);
  await expect(node(page, 'Agent').first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
const overview = async (page: Page) => {
  await page.getByRole('tab', { name: 'overview' }).click();
  const frame = page.frameLocator('iframe[title^="Overview of"]');
  await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
  return frame;
};
async function download(page: Page, button: string) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  const file = await waiting;
  return { name: file.suggestedFilename(), path: await file.path() };
}

test('a walk pauses at the gate, goes back after a rejection and reaches the end', async ({
  page,
}) => {
  await open(page, fixture('feature-delivery'));
  const before = await downloadText(page);
  const paths = () =>
    page
      .locator('.react-flow__edge-interaction')
      .evaluateAll((all) => all.map((path) => path.getAttribute('d')));
  const drawn = await paths();
  await page.getByRole('button', { name: 'Walk through' }).click();
  await expect(panel(page)).toContainText('Preview. No agent runs');
  await page.waitForTimeout(200);
  expect(await paths()).toEqual(drawn);
  await press(page, /^Continue to 1/);
  await expect(title(page)).toHaveText('Planner');
  await expect(title(page)).toBeFocused();
  await expect(look(page, 'Agent Planner')).toHaveAttribute('data-look', 'selected');
  await expect(look(page, 'Agent Implementer')).toHaveAttribute('data-look', 'dimmed');
  await expect(panel(page).getByRole('list', { name: 'Tools' })).toHaveText(/read.*search/);
  await press(page, /^Continue to 2/);
  await expect(title(page)).toHaveText('Approve plan');
  await expect(panel(page)).toContainText('The plan covers the whole request');
  await expect(panel(page)).toContainText('2 of 2 branches not tried yet');
  await press(page, /^Reject/);
  await expect(panel(page)).toContainText('Stay with Planner and say what to change.');
  await press(page, /^Continue to 2/);
  await expect(panel(page)).toContainText('used 1 of 3 times');
  await press(page, /^Approve/);
  await expect(panel(page)).toContainText('Implement the approved plan above.');
  await press(page, /^Continue to 4/);
  await press(page, /^Continue to End/);
  await expect(title(page)).toHaveText('End');
  await expect(panel(page)).toContainText('You have tried every branch.');
  await expect(panel(page)).not.toContainText('**');
  await press(page, 'Leave walkthrough');
  await expect(panel(page)).toHaveCount(0);
  expect(await downloadText(page)).toBe(before);
});

test('a walk works by keyboard, and nothing can be edited during it', async ({ page }) => {
  await open(page, fixture('feature-delivery'));
  await page.keyboard.press('w');
  await expect(title(page)).toHaveText('Start the workflow');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Approve plan');
  // Going on never decides anything.
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Approve plan');
  const count = await nodes(page).count();
  for (const key of ['g', 'Delete', 'c', 'ControlOrMeta+a', 'ControlOrMeta+z']) {
    await page.keyboard.press(key);
  }
  await expect(nodes(page)).toHaveCount(count);
  await page.keyboard.press('2');
  await expect(title(page)).toHaveText('Planner');
  await page.keyboard.press('ArrowLeft');
  await expect(title(page)).toHaveText('Approve plan');
  await page.keyboard.press('1');
  await expect(title(page)).toHaveText('Implementer');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole('toolbar', { name: 'Items' })).toBeVisible();
});

test('branches that were not tried are listed, and one press goes there', async ({ page }) => {
  await open(page, fixture('triage-bug'));
  await page.keyboard.press('w');
  const list = panel(page).locator('details');
  await list.locator('summary').click();
  for (let left = await list.getByRole('listitem').count(); left > 0; left--) {
    await expect(list.getByRole('listitem')).toHaveCount(left);
    await list.getByRole('button').first().click();
    if (left > 1 && !(await list.getAttribute('open').then((value) => value !== null))) {
      await list.locator('summary').click();
    }
  }
  await expect(panel(page)).toContainText('You have tried every branch.');
});

test('a walk opens a sub-flow and comes back', async ({ page }) => {
  await open(
    page,
    changed('feature-delivery', (p) => {
      const [flow] = p.flows;
      const review = flow.nodes.find((n: Json) => n.id === 'review');
      flow.nodes = flow.nodes.map((n: Json) =>
        n.id === 'review' ? { id: 'use', type: 'subflow', flowId: 'part' } : n,
      );
      for (const edge of flow.edges) {
        if (edge.to === 'review') edge.to = 'use';
        if (edge.from === 'review') edge.from = 'use';
      }
      p.view.positions.use = p.view.positions.review;
      p.flows.push({
        id: 'part',
        slug: 'part',
        name: 'Quality',
        description: '',
        mode: 'command',
        nodes: [{ id: 'ps', type: 'start' }, review, { id: 'pe', type: 'end' }],
        edges: [
          { id: 'p1', from: 'ps', to: 'review', kind: 'next' },
          { id: 'p2', from: 'review', to: 'pe', kind: 'next' },
        ],
        groups: [],
      });
      p.view.positions = { ...p.view.positions, ps: { x: 0, y: 0 }, review: { x: 200, y: 0 } };
    }),
  );
  await page.keyboard.press('w');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('1');
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Reviewer');
  await expect(panel(page)).toContainText('in Quality');
  await expect(look(page, 'Agent Reviewer')).toHaveAttribute('data-look', 'selected');
  await expect(node(page, 'Agent Planner')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('End');
  await expect(look(page, 'Sub-flow Quality')).toHaveAttribute('data-look', 'normal');
  await expect(look(page, 'End')).toHaveAttribute('data-look', 'selected');
});

test('the overview explains the workflow, and can leave out long texts', async ({ page }) => {
  await open(page, fixture('feature-delivery'));
  const frame = await overview(page);
  await expect(
    frame.getByText(
      'Only Implementer can change files, run commands and reach outside the project.',
    ),
  ).toBeVisible();
  const row = frame.getByRole('row', { name: /^Planner/ });
  await expect(row.getByRole('cell')).toHaveText(['Yes', 'No', 'No', 'No']);
  await expect(frame.getByRole('img', { name: /^Diagram of Feature delivery/ })).toBeVisible();
  await expect(frame.locator('details').first()).toBeVisible();
  await page.getByRole('switch', { name: 'Show instructions and tasks in full' }).click();
  await expect(frame.locator('details')).toHaveCount(0);
  await expect(frame.getByRole('heading', { name: 'Approval points' })).toBeVisible();
  // The keys of the app also work after a click in the page.
  await frame.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByPlaceholder('Find an item or a command')).toBeFocused();
});

test('the saved page opens on a phone, without a network and without secrets', async ({
  page,
  browser,
}, info) => {
  const token = `ghp_${'a1B2'.repeat(9)}`;
  await open(
    page,
    changed('triage-bug', (p) => {
      p.agents[0].role += `\nUse ${token}`;
    }),
  );
  await overview(page);
  await expect(page.getByText('1 text looked like a secret.')).toBeVisible();
  const { name, path } = await download(page, 'Web page');
  expect(name).toMatch(/-overview\.html$/);
  const text = readFileSync(path, 'utf8');
  expect(text).not.toContain(token);
  const file = info.outputPath('overview.html');
  writeFileSync(file, text);

  const context = await browser.newContext({
    viewport: { width: 380, height: 780 },
    offline: true,
    javaScriptEnabled: false,
  });
  const phone = await context.newPage();
  const asked: string[] = [];
  const errors: string[] = [];
  phone.on('request', (request) => asked.push(request.url()));
  phone.on('console', (message) => errors.push(message.text()));
  await phone.goto(`file://${file}`);
  await expect(phone.getByRole('heading', { level: 1 })).toBeVisible();
  const loaded = asked.filter((url) => !url.startsWith('data:'));
  expect(loaded).toHaveLength(1);
  expect(errors).toEqual([]);
  // Nothing is wider than the screen, except the diagram, which scrolls by itself.
  const box = await phone.locator('main').boundingBox();
  expect(box?.width).toBe(380);
  const wide = await phone
    .locator('main *:not(.diagram *)')
    .evaluateAll(
      (all) => all.filter((element) => element.getBoundingClientRect().right > 381).length,
    );
  expect(wide).toBe(0);
  await context.close();
});

test('the overview is saved as an image and printed', async ({ page }) => {
  await page.addInitScript(() => {
    // Counts instead of opening the print window.
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      get() {
        const view = this.contentDocument?.defaultView;
        if (view) {
          view.print = () => {
            document.documentElement.dataset.printed = this.srcdoc;
          };
        }
        return view;
      },
    });
  });
  await open(page, fixture('feature-delivery'));
  await overview(page);
  const { name, path } = await download(page, 'Image');
  expect(name).toBe('feature-delivery-overview.png');
  const png = readFileSync(path);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(2160);
  expect(png.readUInt32BE(20)).toBeGreaterThan(2000);
  await page.getByRole('button', { name: 'Print or PDF' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-printed', /<details open/);
});

test('the overview can be read in the app on a small screen', async ({ page }) => {
  await open(page, fixture('feature-delivery'));
  await page.setViewportSize({ width: 380, height: 780 });
  await overview(page);
  const outside = await page.locator('button, [role="tab"]').evaluateAll((all) => {
    const boxes = all.map((e) => e.getBoundingClientRect()).filter((box) => box.width > 0);
    return boxes.filter(({ left, right }) => left < 0 || right > 380).length;
  });
  expect(outside).toBe(0);
});
