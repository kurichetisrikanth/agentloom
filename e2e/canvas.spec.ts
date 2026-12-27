import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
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
  saved,
  threeAgents,
} from './helpers';

const fixture = (name: string) => readFileSync(`fixtures/${name}/project.json`, 'utf8');

test('drop on a line inserts a step, and drop on empty canvas adds one', async ({ page }) => {
  await page.goto('/');
  const target = await centre(line(page, 'Start', 'End'));
  await drag(page, await centre(dock(page, 'Agent')), { x: target.x + 60, y: target.y }, () =>
    expect(page.getByText('Insert the agent here')).toBeVisible(),
  );
  await expect(line(page, 'Start', 'Agent')).toHaveCount(1);
  await expect(line(page, 'Agent', 'End')).toHaveCount(1);
  await drag(page, await centre(dock(page, 'Prompt')), { x: 500, y: 250 });
  await expect(nodes(page)).toHaveCount(4);
  await expect(lines(page)).toHaveCount(2);
});

test('one instruction dropped on two agents is shared', async ({ page }) => {
  await threeAgents(page);
  await drag(
    page,
    await centre(dock(page, 'Instruction')),
    await centre(node(page, 'Agent Agent').first()),
    async () => {
      await expect(page.getByText('Attach to Agent', { exact: true })).toBeVisible();
      await expect(node(page, 'Agent Agent').first().locator('.al-node')).toHaveAttribute(
        'data-look',
        'over',
      );
      await expect(node(page, 'Agent Agent 2').locator('.al-node')).toHaveAttribute(
        'data-look',
        'drop',
      );
      await expect(node(page, 'Start').locator('.al-node')).toHaveAttribute('data-look', 'dimmed');
    },
  );
  await expect(node(page, 'Agent Agent, 1 attached')).toHaveCount(1);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  const item = page.getByRole('complementary', { name: 'Library' }).getByText('On 1 agent');
  await drag(page, await centre(item), await centre(node(page, 'Agent Agent 2')));
  await expect(node(page, 'Agent Agent 2, 1 attached')).toHaveCount(1);
  await expect(page.getByText('On 2 agents')).toBeVisible();
  const project = JSON.parse(await downloadText(page));
  expect(project.instructions).toHaveLength(1);
  const id = project.instructions[0].id;
  expect(project.agents.map((a: { instructionIds: string[] }) => a.instructionIds)).toEqual([
    [id],
    [id],
    [],
  ]);

  // The same item again is refused, with a reason.
  await drag(
    page,
    await centre(page.getByText('On 2 agents')),
    await centre(node(page, 'Agent Agent 2')),
  );
  await expect(page.getByText('Agent 2 already has this instruction.')).toBeVisible();

  // Deleting an agent keeps the shared item.
  await node(page, 'Agent Agent, 1 attached').click();
  await page.keyboard.press('Delete');
  await expect(page.getByText('On 1 agent')).toBeVisible();
  await expect(line(page, 'Start', 'Agent 2')).toHaveCount(1);
});

test('an attached item can be dragged from one agent to another', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 2').click();
  await page.keyboard.press('2');
  const chip = node(page, 'Agent Agent 2').getByRole('listitem').first();
  await drag(page, await centre(chip), await centre(node(page, 'Agent Agent 3')));
  await expect(node(page, 'Agent Agent 3, 1 attached')).toHaveCount(1);
});

test('an instruction card can be dragged onto an agent', async ({ page }) => {
  await threeAgents(page);
  await page.keyboard.press('2');
  const card = node(page, 'Instruction');
  await expect(card).toBeFocused();
  await page.waitForTimeout(300);
  await drag(page, await centre(card), await centre(node(page, 'Agent Agent 2')), () =>
    expect(page.getByText('Attach to Agent 2', { exact: true })).toBeVisible(),
  );
  await expect(card).toHaveCount(0);
  await expect(node(page, 'Agent Agent 2, 1 attached')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(card).toHaveCount(1);
});

test('steps connect by dragging a line, and loops are refused', async ({ page }) => {
  await threeAgents(page);
  const out = (name: string) => node(page, name).first().locator('.react-flow__handle-right');
  await drag(page, await centre(out('Agent Agent')), await centre(node(page, 'Agent Agent 3')));
  await expect(line(page, 'Agent', 'Agent 3')).toHaveCount(1);
  await expect(line(page, 'Agent', 'Agent 2')).toHaveCount(0);
  await drag(
    page,
    await centre(out('Agent Agent 3')),
    await centre(node(page, 'Agent Agent').first()),
  );
  await expect(page.getByText('This would make the workflow go round forever.')).toBeVisible();
  await expect(line(page, 'Agent 3', 'Agent')).toHaveCount(0);
});

test('quick add works from a line pulled into space and from the plus on a line', async ({
  page,
}) => {
  await threeAgents(page);
  const end = await centre(node(page, 'Agent Agent 3').locator('.react-flow__handle-right'));
  await drag(page, end, { x: end.x + 20, y: end.y + 200 });
  await page.getByRole('option', { name: 'Skill' }).click();
  await expect(line(page, 'Agent 3', 'Skill')).toHaveCount(1);
  await expect(line(page, 'Skill', 'End')).toHaveCount(1);
  await page.keyboard.press('f');
  await page.waitForTimeout(300);
  await page
    .getByRole('button', { name: 'Add a step between Start and Agent', exact: true })
    .click();
  await page.getByRole('option', { name: 'Prompt' }).click();
  await expect(line(page, 'Start', 'Prompt')).toHaveCount(1);
  await expect(line(page, 'Prompt', 'Agent')).toHaveCount(1);
});

test('one drag is one undo step, and positions survive a reload', async ({ page }) => {
  await threeAgents(page);
  const agent = node(page, 'Agent Agent 2');
  const before = await centre(agent);
  await drag(page, { x: before.x, y: before.y - 35 }, { x: before.x + 30, y: before.y + 120 });
  const moved = await downloadText(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await page.waitForTimeout(100);
  expect((await centre(agent)).y).toBeCloseTo(before.y, 0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved(page);
  await page.reload();
  await expect(nodes(page)).toHaveCount(5);
  expect(await downloadText(page)).toBe(moved);
});

test('everything can be undone, redone and reloaded', async ({ page }) => {
  await page.goto('/');
  const start = await downloadText(page);
  await page.keyboard.press('Escape');
  for (const key of ['1', '2', '1', '1', '4']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(60);
  }
  const end = await downloadText(page);
  const undo = page.getByRole('button', { name: 'Undo', exact: true }).first();
  const redo = page.getByRole('button', { name: 'Redo' });
  while (await undo.isEnabled()) await undo.click();
  expect(await downloadText(page)).toBe(start);
  while (await redo.isEnabled()) await redo.click();
  expect(await downloadText(page)).toBe(end);
  await saved(page);
  await page.reload();
  await expect(nodes(page)).toHaveCount(6);
  expect(await downloadText(page)).toBe(end);
});

test('the undo offer belongs to the last change only', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 2').click();
  // Without pauses, so the first message is still closing when the last one opens.
  await page.keyboard.press('2');
  await page.keyboard.press('1');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(500);
  await expect(page.getByText('Instruction attached to Agent 2')).toHaveCount(0);
  const message = page.getByRole('listitem').filter({ hasText: 'Agent 4 removed' });
  await message.getByRole('button', { name: 'Undo' }).click();
  await expect(node(page, 'Agent Agent 4')).toHaveCount(1);
  await expect(node(page, 'Agent Agent 2, 1 attached')).toHaveCount(1);
});

test('a workflow can be built with only the keyboard', async ({ page }) => {
  await threeAgents(page);
  await page.keyboard.press('ArrowRight');
  await expect(node(page, 'Start')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(node(page, 'Agent Agent').first()).toBeFocused();
  // Rename
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.keyboard.type('Planner');
  await page.keyboard.press('Enter');
  await expect(node(page, 'Agent Planner')).toBeFocused();
  // Attach
  await page.keyboard.press('a');
  await page.keyboard.type('new skill');
  await page.keyboard.press('Enter');
  await expect(node(page, 'Agent Planner, 1 attached')).toHaveCount(1);
  await expect(node(page, 'Agent Planner')).toBeFocused();
  // Connect
  await page.keyboard.press('c');
  await page.keyboard.type('agent 3');
  await page.keyboard.press('Enter');
  await expect(line(page, 'Planner', 'Agent 3')).toHaveCount(1);
  // Move
  const before = await centre(node(page, 'Agent Planner'));
  await page.keyboard.press('Shift+ArrowDown');
  await expect
    .poll(async () => (await centre(node(page, 'Agent Planner'))).y)
    .toBeGreaterThan(before.y);
  // Insert into a line that was reached with Tab
  await line(page, 'Start', 'Planner').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('3');
  await expect(line(page, 'Start', 'Prompt')).toHaveCount(1);
});

test('copy, paste, duplicate, select all and tidy', async ({ page }) => {
  await threeAgents(page);
  await node(page, 'Agent Agent 3').click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(node(page, 'Agent Agent 4')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(nodes(page)).toHaveCount(10);
  await page.keyboard.press('Shift+L');
  await page.waitForTimeout(700);
  const boxes = await Promise.all((await nodes(page).all()).map((item) => item.boundingBox()));
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      if (!a || !b) throw new Error('Not visible');
      const apart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      expect(apart).toBe(true);
    }
  }
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await expect(nodes(page)).toHaveCount(2);
});

test('zoom levels change what an agent shows', async ({ page }) => {
  await threeAgents(page);
  const agent = node(page, 'Agent Agent 2');
  await agent.click();
  await page.keyboard.press('2');
  const out = page.getByRole('button', { name: 'Zoom out' });
  const zoom = page.locator('[data-zoom]');
  while ((await zoom.getAttribute('data-zoom')) !== 'middle') {
    await out.click();
    await page.waitForTimeout(220);
  }
  await expect(agent.getByText('1 instruction')).toBeVisible();
  await expect(agent.getByRole('listitem')).toHaveCount(0);
  while ((await zoom.getAttribute('data-zoom')) !== 'far') {
    await out.click();
    await page.waitForTimeout(220);
  }
  await expect(agent.getByText('1 instruction')).toBeHidden();
  await expect(agent.getByText('Agent 2')).toBeVisible();
});

test('projects are listed, opened, copied and deleted', async ({ page }) => {
  await page.goto('/');
  for (const name of ['feature-delivery', 'triage-bug']) {
    await openFile(page, fixture(name));
    await saved(page);
  }
  await expect(node(page, 'Decision')).toHaveCount(1);
  expect(JSON.parse(await downloadText(page))).toEqual(JSON.parse(fixture('triage-bug')));

  const projects = async () => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByPlaceholder('Find an item or a command').fill('All projects');
    await page.keyboard.press('Enter');
  };
  await projects();
  await page.getByRole('button', { name: /^Feature delivery/ }).click();
  await expect(node(page, 'Gate')).toHaveCount(1);

  // A changed file with the same ID never replaces the stored one without asking.
  await openFile(page, fixture('triage-bug').replace('"name": "Triage bug"', '"name": "Changed"'));
  await page.getByRole('button', { name: 'Keep both' }).click();
  await expect(page.getByRole('button', { name: 'Changed' })).toBeVisible();
  await projects();
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: 'Delete Changed' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(nodes(page)).toHaveCount(2);

  await openFile(page, '{"schemaVersion": 1}');
  await expect(page.getByText('This file cannot be opened.')).toBeVisible();
});

test('two tabs with the same project never overwrite each other', async ({ page, context }) => {
  await threeAgents(page);
  await saved(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(nodes(other)).toHaveCount(5);
  await other.keyboard.press('1');
  await saved(other);
  await page.keyboard.press('3');
  await expect(page.getByRole('alert')).toContainText('changed in another tab');
  await page.getByRole('button', { name: 'Keep mine as a copy' }).click();
  await saved(page);
  await page.reload();
  await expect(node(page, 'Prompt')).toHaveCount(1);
  await other.reload();
  await expect(node(other, 'Agent Agent 4')).toHaveCount(1);
});

for (const theme of ['light', 'dark'] as const) {
  test(`canvas screenshots in the ${theme} theme`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: theme });
    const shot = async (name: string) => {
      await page.waitForTimeout(250);
      await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
    };
    await threeAgents(page);
    await node(page, 'Agent Agent 2').click();
    await page.keyboard.press('2');
    await shot('chain');
    await drag(
      page,
      await centre(dock(page, 'Instruction')),
      await centre(node(page, 'Agent Agent 3')),
      () => shot('drop-target'),
    );
    await line(page, 'Start', 'Agent').focus();
    await page.keyboard.press('Enter');
    await shot('line');
    await openFile(page, fixture('triage-bug'));
    await expect(node(page, 'Decision')).toHaveCount(1);
    await shot('triage');
    await openFile(page, fixture('feature-delivery'));
    await expect(node(page, 'Gate')).toHaveCount(1);
    // One on the approval and one on the way back.
    await expect(page.getByRole('button', { name: 'Add a step between Approve' })).toHaveCount(2);
    await shot('feature');
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByPlaceholder('Find an item or a command').fill('All projects');
    await page.keyboard.press('Enter');
    await shot('projects');
  });
}

test('dragging stays smooth with 100 nodes', async ({ page }) => {
  const project = JSON.parse(fixture('feature-delivery'));
  const [flow] = project.flows;
  const template = project.agents[1];
  project.agents = Array.from({ length: 98 }, (_, i) => ({
    ...template,
    id: `a${i}`,
    slug: `a${i}`,
    name: `Worker ${i}`,
  }));
  const ids = project.agents.map((_: unknown, i: number) => `s${i}`);
  flow.nodes = [
    { id: 'start', type: 'start' },
    ...ids.map((id: string, i: number) => ({ id, type: 'agent', agentId: `a${i}`, task: '' })),
    { id: 'end', type: 'end' },
  ];
  const all = ['start', ...ids, 'end'];
  flow.edges = all.slice(1).map((to, i) => ({ id: `e${i}`, from: all[i], to, kind: 'next' }));
  project.instructions = project.instructions.slice(0, 1);
  project.view.positions = Object.fromEntries(
    all.map((id, i) => [id, { x: (i % 10) * 320, y: Math.floor(i / 10) * 220 }]),
  );
  await page.goto('/');
  await openFile(page, JSON.stringify(project));
  await expect(nodes(page)).toHaveCount(100);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const frames: number[] = [];
    let last = performance.now();
    const tick = (now: number) => {
      frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    Object.assign(window, { frames });
  });
  const from = await centre(node(page, 'Agent Worker 44'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.evaluate(() => (window as unknown as { frames: number[] }).frames.splice(0));
  for (let i = 0; i < 120; i++) {
    await page.mouse.move(from.x + Math.sin(i / 10) * 200, from.y + Math.cos(i / 10) * 100);
  }
  const frames = await page.evaluate(() => (window as unknown as { frames: number[] }).frames);
  await page.mouse.up();
  frames.sort((a, b) => a - b);
  const at = (part: number) => Math.round(frames[Math.floor(frames.length * part)] ?? 0);
  const result = `median ${at(0.5)} ms, 95% under ${at(0.95)} ms, ${frames.length} frames`;
  test.info().annotations.push({ type: 'frames', description: result });
  console.log(result);
  // Generous, because CI machines draw without a graphics card.
  expect(at(0.5)).toBeLessThan(40);
});
