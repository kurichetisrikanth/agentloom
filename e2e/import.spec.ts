import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { node, nodes, openFile, saved, start } from './helpers';

const feature = readFileSync('fixtures/feature-delivery/project.json', 'utf8');
const dialog = (page: Page) => page.getByRole('dialog');
const library = (page: Page) => page.locator('#library');
const inspector = (page: Page) => page.locator('#inspector');
type Files = Record<string, string>;
const PLANNER = '.github/agents/planner.agent.md';

async function command(page: Page, name: string) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Find an item or a command').fill(name);
  await page.keyboard.press('Enter');
}
const openImport = (page: Page) => command(page, 'Import Copilot files');

async function choose(page: Page, files: { name: string; content: string | Uint8Array }[]) {
  const waiting = page.waitForEvent('filechooser');
  await dialog(page).getByRole('button', { name: 'Choose a ZIP or single files' }).click();
  await (await waiting).setFiles(
    files.map(({ name, content }) => ({
      name,
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(content),
    })),
  );
}
const zip = (files: Files) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));

/** Downloads the ZIP of the open project. */
async function exportZip(page: Page, withProject = false): Promise<Files> {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  if (withProject) await dialog(page).getByLabel('Include the project file').click();
  const waiting = page.waitForEvent('download');
  await dialog(page).getByRole('button', { name: 'Download ZIP' }).click();
  const bytes = readFileSync(await (await waiting).path());
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  return Object.fromEntries(
    Object.entries(unzipSync(bytes)).map(([path, content]) => [path, strFromU8(content)]),
  );
}
async function openFeature(page: Page) {
  await start(page);
  await openFile(page, feature);
  await expect(node(page, 'Agent Planner')).toBeVisible();
  await saved(page);
}

test('a role edited at work comes back into the open project, and undo takes it out', async ({
  page,
}) => {
  await openFeature(page);
  const files = await exportZip(page);
  const text = files[PLANNER]?.replace(
    'You plan software changes.',
    'You plan like a chess player.',
  );
  await openImport(page);
  await choose(page, [{ name: 'work.zip', content: zip({ ...files, [PLANNER]: text ?? '' }) }]);
  const report = dialog(page);
  await expect(report.getByLabel(/Into the open project/)).toBeChecked();
  const changes = report.getByRole('region', { name: 'Changed since the export' });
  await expect(changes.getByRole('listitem')).toHaveCount(1);
  await expect(changes).toContainText('chess player');
  await expect(report.getByRole('region', { name: 'Not changed' })).toContainText(
    'reviewer.agent.md',
  );
  await report.getByRole('button', { name: 'Update the open project' }).click();
  await expect(dialog(page)).toHaveCount(0);
  // The workflow is still complete, and the next export is what was at work.
  await expect(nodes(page)).toHaveCount(7);
  expect(await exportZip(page)).toEqual({ ...files, [PLANNER]: text });
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  expect(await exportZip(page)).toEqual(files);
});

test('the project file brings the workflow back, and a file can be left out', async ({ page }) => {
  await openFeature(page);
  const files = await exportZip(page, true);
  const own = await exportZip(page);
  const text = files[PLANNER]?.replace('You plan software changes.', 'Edited.') ?? '';
  await openImport(page);
  await choose(page, [{ name: 'work.zip', content: zip({ ...files, [PLANNER]: text }) }]);
  await expect(dialog(page)).toContainText('The project file is included');
  await dialog(page)
    .getByRole('checkbox', { name: /planner/ })
    .uncheck();
  await dialog(page).getByRole('button', { name: 'Open the project' }).click();
  await expect(page.getByText('This project is already open.')).toBeVisible();

  await openImport(page);
  await choose(page, [{ name: 'work.zip', content: zip({ ...files, [PLANNER]: text }) }]);
  await dialog(page).getByRole('button', { name: 'Open the project' }).click();
  await dialog(page).getByRole('button', { name: 'Keep both' }).click();
  await expect(node(page, 'Agent Planner')).toBeVisible();
  await expect.poll(() => exportZip(page)).toEqual({ ...own, [PLANNER]: text });
});

test('a folder from another project is reported and opened as a new one', async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle('shop', { create: true }),
    });
  });
  await start(page);
  const files: Files = {
    '.github/agents/helper.md':
      '---\ndescription: Helps\ntools: [read, codebase]\ncolor: blue\n---\n# Helper\n\n<img src=x onerror="window.hacked = 1"><script>window.hacked = 1</script>\n',
    '.github/agents/broken.agent.md': '---\nname: Broken\nNo end',
    '.github/prompts/notes.prompt.md': '---\ndescription: Notes\nmodel: GPT\n---\nWrite notes.\n',
    '.github/skills/deploy/SKILL.md': '---\nname: deploy\ndescription: Deploys\n---\nSteps.\n',
    '.github/skills/deploy/run.sh': 'echo hi',
    '.github/copilot-instructions.md': 'Use tabs.\n',
    'node_modules/x/README.md': 'no',
  };
  await page.evaluate(async (all) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('shop', {
      create: true,
    });
    for (const [path, text] of Object.entries(all)) {
      const parts = path.split('/');
      let folder = root;
      for (const name of parts.slice(0, -1)) {
        folder = await folder.getDirectoryHandle(name, { create: true });
      }
      const file = await folder.getFileHandle(parts.at(-1) ?? '', { create: true });
      const writer = await file.createWritable();
      await writer.write(text);
      await writer.close();
    }
  }, files);
  await openImport(page);
  await dialog(page).getByRole('button', { name: 'Choose a folder' }).click();
  const part = (name: string) => dialog(page).getByRole('region', { name, exact: true });
  await expect(part('Not understood')).toContainText('no closing --- line');
  await expect(part('Converted')).toContainText('model (GPT)');
  await expect(part('Found')).toContainText('not known to AgentLoom: the tools codebase');
  await expect(part('Not taken')).toContainText('run.sh');
  await expect(dialog(page)).not.toContainText('README');
  await page.screenshot({ path: info.outputPath('report-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: info.outputPath('report-dark.png') });
  await dialog(page).getByRole('button', { name: 'Open the project' }).click();

  await expect(page.locator('button[aria-haspopup="menu"]').first()).toHaveText('shop');
  await expect(library(page)).toContainText('deploy', { ignoreCase: true });
  await library(page).getByRole('button', { name: 'Edit helper', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(inspector(page).getByLabel('Role', { exact: true })).toHaveValue(/onerror/);
  await inspector(page).getByRole('tab', { name: 'Tools' }).click();
  await expect(inspector(page)).toContainText('color: blue');
  await page.waitForTimeout(250);
  await page.screenshot({ path: info.outputPath('kept-dark.png') });
  await inspector(page).getByRole('button', { name: 'Remove codebase' }).click();
  await expect(inspector(page).getByText('Other tools from the imported file')).toHaveCount(0);
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
});

test('pasted text updates an agent of the open project', async ({ page }) => {
  await openFeature(page);
  const files = await exportZip(page);
  await openImport(page);
  await dialog(page).getByRole('button', { name: 'Paste the text of a file' }).click();
  await dialog(page)
    .getByLabel(/The whole file/)
    .fill(files[PLANNER]?.replace('You plan software changes.', 'Pasted.') ?? '');
  await expect(dialog(page).getByLabel('What is it?')).toHaveValue('agent');
  await expect(dialog(page).getByLabel(/File name at work/)).toHaveValue('planner');
  await dialog(page).getByRole('button', { name: 'Read it' }).click();
  await dialog(page).getByRole('button', { name: 'Update the open project' }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect((await exportZip(page))[PLANNER]).toContain('Pasted. Study');
});

test('broken files never touch the open project', async ({ page }) => {
  await openFeature(page);
  await openImport(page);
  await choose(page, [{ name: 'bad.zip', content: 'not a zip' }]);
  await expect(dialog(page).getByRole('alert')).toContainText('bad.zip cannot be opened');
  await choose(page, [{ name: 'readme.md', content: 'Hello' }]);
  await expect(dialog(page).getByRole('alert')).toContainText('no Copilot files');
  await choose(page, [
    { name: 'a.agent.md', content: new Uint8Array([255, 254, 0, 1]) },
    { name: 'agentloom.project.json', content: '{"schemaVersion": 1, "agents": 7}' },
  ]);
  const wrong = dialog(page).getByRole('region', { name: 'Not understood' });
  await expect(wrong).toContainText('not a text file');
  await expect(wrong).toContainText('agentloom.project.json');
  await expect(dialog(page).getByRole('button', { name: 'Open the project' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(nodes(page)).toHaveCount(7);
  await page.reload();
  await expect(nodes(page)).toHaveCount(7);
});

test('an item saved to my library can be used in another project', async ({ page }, info) => {
  await openFeature(page);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await library(page)
    .getByRole('button', { name: 'Save Implementer to my library' })
    .press('Enter');
  await expect(page.getByText('Implementer saved to your library')).toBeVisible();
  await command(page, 'New project');
  await expect(nodes(page)).toHaveCount(2);
  await library(page).getByRole('tab', { name: 'My library' }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: info.outputPath('library-light.png') });
  await library(page).getByRole('button', { name: 'Implementer', exact: true }).click();
  await expect(node(page, 'Agent Implementer')).toBeVisible();
  await library(page).getByRole('tab', { name: 'This project' }).click();
  await expect(library(page)).toContainText('Coding standards');
  // The item and its step are one undo step.
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(nodes(page)).toHaveCount(2);
  await expect(library(page)).toContainText('Nothing here yet');
  await library(page).getByRole('tab', { name: 'My library' }).click();
  await library(page).getByRole('button', { name: 'Delete Implementer from' }).press('Enter');
  await expect(library(page)).toContainText('Nothing saved yet');
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(library(page)).toContainText('Implementer');
});

test('every template opens as its own project, ready to export', async ({ page }, info) => {
  await start(page);
  await page.waitForTimeout(250);
  await page.screenshot({ path: info.outputPath('empty-light.png') });
  await page.getByRole('button', { name: 'Start from a template' }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: info.outputPath('templates-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: info.outputPath('templates-dark.png') });
  await page.keyboard.press('Escape');
  const names = [
    'Plan, implement and review',
    'Bug triage',
    'Code review',
    'Test writer',
    'Documentation writer',
    'AI software development life cycle',
  ];
  for (const [i, name] of names.entries()) {
    await command(page, 'Start from a template');
    await dialog(page)
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
    await expect(page.locator('button[aria-haspopup="menu"]').first()).toHaveText(name);
    await expect(page.locator('#open-problems')).toHaveText('No problems');
    await page.waitForTimeout(400);
    await page.screenshot({ path: info.outputPath(`template-${i + 1}.png`) });
    expect(Object.keys(await exportZip(page))).toContain('AGENT-RUN-GUIDE.md');
  }
  await command(page, 'All projects');
  await expect(dialog(page).getByRole('listitem')).toHaveCount(names.length);
});
