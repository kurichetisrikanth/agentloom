import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { node, openFile, start } from './helpers';

const fixture = (name: string) => readFileSync(`fixtures/${name}/project.json`, 'utf8');
type Json = ReturnType<typeof JSON.parse>;
const changed = (name: string, change: (project: Json) => void) => {
  const project = JSON.parse(fixture(name));
  change(project);
  return JSON.stringify(project);
};
const dialog = (page: Page) => page.getByRole('dialog');
const files = (page: Page) => page.getByRole('region', { name: 'Files' });
const inspector = (page: Page) => page.locator('#inspector');
const problems = (page: Page) => page.locator('#open-problems');
const list = (page: Page) => page.getByRole('region', { name: 'Problems', exact: true });
const openExport = (page: Page) =>
  page.getByRole('button', { name: 'Export', exact: true }).click();
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function open(page: Page, text: string) {
  await start(page);
  await openFile(page, text);
  await expect(node(page, 'Agent').first()).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
}

/** A folder in the browser's own file system stands in for the one the user would choose. */
async function useFolder(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle('work', { create: true }),
    });
  });
}
const inFolder = (page: Page, path: string, text?: string) =>
  page.evaluate(
    async ([path, text]) => {
      const names = (path ?? '').split('/');
      const root = await navigator.storage.getDirectory();
      let folder = await root.getDirectoryHandle('work', { create: true });
      const write = text !== undefined;
      try {
        for (const name of names.slice(0, -1)) {
          folder = await folder.getDirectoryHandle(name, { create: write });
        }
        const file = await folder.getFileHandle(names.at(-1) ?? '', { create: write });
        if (write) {
          const writer = await file.createWritable();
          await writer.write(text);
          await writer.close();
        }
        return await (await file.getFile()).text();
      } catch {
        return null;
      }
    },
    [path, text] as const,
  );

test('three mistakes are found and fixed from the problems list', async ({ page }) => {
  await open(
    page,
    changed('feature-delivery', (p) => {
      // An unsafe tool before a Strict gate, a loop without a limit, and an unusable name.
      p.agents.find((a: Json) => a.id === 'planner').tools.push('edit');
      delete p.flows[0].edges.find((e: Json) => e.id === 'e4').maxAttempts;
      p.skills[0].slug = 'Feature Request';
    }),
  );
  await expect(problems(page)).toHaveText('3 problems');
  await expect(node(page, 'Agent Planner')).toContainText('1 problem');
  await expect(node(page, 'Agent Planner')).toHaveAttribute('aria-label', /1 problem$/);
  await expect(node(page, 'Gate')).toContainText('1 problem');
  await problems(page).click();
  await list(page).getByRole('button', { name: 'Turn off those tools' }).click();
  await expect(problems(page)).toHaveText('2 problems');
  await list(page).getByRole('button', { name: 'Limit to 3 attempts' }).click();
  await list(page).getByRole('button', { name: 'Use a valid name' }).click();
  await expect(problems(page)).toHaveText('No problems');
  await expect(node(page, 'Agent Planner')).not.toContainText('problem');
  // Each fix is one undo step.
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(problems(page)).toHaveText('1 problem');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await openExport(page);
  await expect(page.getByRole('button', { name: 'Download ZIP' })).toBeEnabled();
});

test('a problem is explained and fixed on its node, without a mouse', async ({ page }) => {
  await open(
    page,
    changed('feature-delivery', (p) => p.agents[0].tools.push('execute')),
  );
  await node(page, 'Agent Planner').focus();
  await page.keyboard.press('Enter');
  const here = inspector(page).getByRole('region', { name: 'Problems here' });
  await expect(here).toContainText('comes before the Strict gate');
  await here.getByRole('button', { name: 'Turn off those tools' }).press('Enter');
  await expect(here).toHaveCount(0);
});

test('the canvas and the files lead to each other', async ({ page }) => {
  await open(page, fixture('feature-delivery'));
  await page.getByRole('tab', { name: 'files' }).click();
  const article = files(page).getByRole('article');
  // From the canvas to the text.
  await node(page, 'Agent Reviewer').click();
  await expect(article).toHaveAttribute('aria-label', '.github/agents/reviewer.agent.md');
  await expect(article.locator('[data-shown="true"]').first()).toContainText('name: Reviewer');
  await node(page, 'Gate').click();
  await expect(article).toHaveAttribute('aria-label', '.github/agents/planner.agent.md');
  await expect(article.locator('[data-shown="true"]')).toContainText('needs human approval');
  // From the text to the canvas, also with the keyboard.
  await files(page).getByRole('button', { name: 'AGENT-RUN-GUIDE.md' }).click();
  await article.getByRole('button', { name: /\*\*Implementer\*\*.*approved plan/ }).press('Enter');
  await expect(node(page, 'Agent Implementer')).toHaveClass(/selected/);
  await files(page).getByRole('button', { name: 'reviewer.agent.md' }).click();
  await article.getByRole('button', { name: /## Coding standards/ }).click();
  await expect(node(page, 'Agent Reviewer')).toHaveClass(/selected/);
  await article.getByText('What takes the space?').click();
  await expect(article.getByRole('list')).toContainText('Coding standards');
  // Back to where it is written.
  await article.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(inspector(page)).toContainText('Instruction');
  await expect(inspector(page).getByLabel('Name', { exact: true })).toHaveValue('Coding standards');
});

test('the preview is the same as the ZIP', async ({ page }) => {
  await open(page, fixture('triage-bug'));
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const waiting = page.waitForEvent('download');
  await openExport(page);
  await page.getByRole('button', { name: 'Download ZIP' }).click();
  const zip = Object.entries(unzipSync(readFileSync(await (await waiting).path())));
  await expect(dialog(page)).toContainText('Run it at work');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'files' }).click();
  await expect(files(page).getByRole('list').first().getByRole('listitem')).toHaveCount(zip.length);
  for (const [path, data] of zip) {
    await files(page).getByTitle(path).click();
    await expect(files(page).getByRole('article')).toHaveAttribute('aria-label', path);
    await files(page).getByRole('button', { name: 'Copy file' }).click();
    await expect(files(page).getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await clipboard(page)).toBe(strFromU8(data));
  }
});

test('a draft with problems is shown but cannot be copied', async ({ page }) => {
  await open(
    page,
    changed('triage-bug', (p) => (p.agents[0].role = '')),
  );
  await page.getByRole('tab', { name: 'files' }).click();
  await expect(files(page)).toContainText('This is a draft. Fix 1 problem before');
  await expect(files(page).getByRole('button', { name: 'Copy file' })).toBeDisabled();
});

test('a folder keeps its own files unless they are ticked', async ({ page }) => {
  await useFolder(page);
  await open(page, fixture('feature-delivery'));
  const [planner, reviewer] = ['planner', 'reviewer'].map((n) => `.github/agents/${n}.agent.md`);
  await inFolder(page, planner ?? '', 'my planner\n');
  await inFolder(page, reviewer ?? '', 'my reviewer\n');
  await openExport(page);
  await dialog(page).getByRole('button', { name: 'Write into a folder' }).click();
  await dialog(page).getByRole('button', { name: 'Choose a folder' }).click();
  await expect(dialog(page)).toContainText('Different in work');
  await expect(dialog(page)).toContainText('my planner');
  await expect(dialog(page).getByRole('checkbox', { checked: true })).toHaveCount(0);
  await dialog(page)
    .getByRole('checkbox', { name: /planner/ })
    .check();
  await dialog(page).getByRole('button', { name: 'Write 5 files' }).click();
  await expect(dialog(page)).toContainText('5 files written to work. 1 different file was left');
  const expected = (path: string) =>
    readFileSync(`fixtures/feature-delivery/expected/${path}`, 'utf8');
  expect(await inFolder(page, planner ?? '')).toBe(expected(planner ?? ''));
  expect(await inFolder(page, reviewer ?? '')).toBe('my reviewer\n');
  expect(await inFolder(page, 'AGENT-RUN-GUIDE.md')).toBe(expected('AGENT-RUN-GUIDE.md'));
});

test('a file that changes while you look is not replaced', async ({ page }) => {
  await useFolder(page);
  await open(page, fixture('feature-delivery'));
  await openExport(page);
  await dialog(page).getByRole('button', { name: 'Write into a folder' }).click();
  await dialog(page).getByRole('button', { name: 'Choose a folder' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Write 6 files' })).toBeVisible();
  await inFolder(page, 'AGENT-RUN-GUIDE.md', 'written meanwhile');
  await dialog(page).getByRole('button', { name: 'Write 6 files' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('has changed since you looked');
  expect(await inFolder(page, 'AGENT-RUN-GUIDE.md')).toBe('written meanwhile');
  expect(await inFolder(page, '.github/agents/planner.agent.md')).toBeNull();
});

test('script, merge help, options and run steps', async ({ page }) => {
  await open(
    page,
    changed('feature-delivery', (p) => {
      p.instructions[0].scope = { type: 'repository' };
      for (const agent of p.agents) agent.instructionIds = [];
      p.instructions[0].body = 'Ask {{TEAM}}.';
      p.mcpServers.push({
        id: 'm',
        name: 'docs',
        connection: { type: 'http', url: 'https://example.com/mcp' },
      });
    }),
  );
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openExport(page);
  await expect(dialog(page)).toContainText('Fill in {{TEAM}} at work');
  await dialog(page).getByRole('switch', { name: 'Include .mcp.json' }).click();
  await dialog(page).getByRole('switch', { name: 'Include the project file' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Copy .mcp.json' })).toBeVisible();

  await dialog(page).getByRole('button', { name: 'Setup script' }).click();
  const waiting = page.waitForEvent('download');
  await dialog(page).getByRole('button', { name: 'Download agentloom-setup.ps1' }).click();
  const script = readFileSync(await (await waiting).path(), 'utf8');
  expect(script.startsWith('\ufeff')).toBe(true);
  expect(script).toContain("Add-NewFile 'agentloom.project.json'");
  await dialog(page).getByRole('radio', { name: /Bash/ }).check();
  await expect(dialog(page).getByLabel('Setup script')).toHaveValue(/^#!\/usr\/bin\/env bash/);
  await dialog(page).getByRole('button', { name: 'Back' }).click();

  await dialog(page).getByRole('button', { name: 'Help me merge them' }).click();
  await dialog(page).getByLabel('Paste the file you have now').fill('# Mine');
  await dialog(page).getByRole('button', { name: 'Copy the merged file' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await clipboard(page)).toMatch(/^# Mine\n\n<!-- agentloom:start feature-delivery -->/);
  await dialog(page).getByRole('button', { name: 'Back' }).click();

  await dialog(page).getByRole('button', { name: 'How to run it' }).click();
  const second = dialog(page)
    .getByRole('listitem')
    .filter({ hasText: 'Select the agent Implementer' });
  await second.getByRole('button', { name: 'Copy' }).click();
  await expect(second.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await clipboard(page)).toBe('Implement the approved plan above.');
});

for (const theme of ['light', 'dark'] as const) {
  test(`check and export screenshots in the ${theme} theme`, async ({ page }, info) => {
    await useFolder(page);
    await page.emulateMedia({ colorScheme: theme });
    const shot = async (name: string) => {
      await page.waitForTimeout(350);
      await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
    };
    await open(
      page,
      changed('feature-delivery', (p) => {
        p.agents[0].tools.push('edit');
        p.agents[2].role = 'Ask {{TEAM}}.';
        delete p.flows[0].edges.find((e: Json) => e.id === 'e4').maxAttempts;
      }),
    );
    await problems(page).click();
    await node(page, 'Agent Planner').click();
    await shot('problems');
    await list(page).getByRole('button', { name: 'Turn off those tools' }).click();
    await list(page).getByRole('button', { name: 'Limit to 3 attempts' }).click();
    await problems(page).click();
    await page.getByRole('tab', { name: 'files' }).click();
    await node(page, 'Gate').click();
    await shot('files');
    await inFolder(page, '.github/agents/planner.agent.md', '---\nname: Planner\n---\nMine\n');
    await openExport(page);
    await shot('export');
    await dialog(page).getByRole('button', { name: 'Write into a folder' }).click();
    await dialog(page).getByRole('button', { name: 'Choose a folder' }).click();
    await expect(dialog(page)).toContainText('Different in work');
    await shot('folder');
    await dialog(page).getByRole('button', { name: 'Back' }).click();
    await dialog(page).getByRole('button', { name: 'Setup script' }).click();
    await shot('script');
    await dialog(page).getByRole('button', { name: 'Back' }).click();
    await dialog(page).getByRole('button', { name: 'How to run it' }).click();
    await shot('run');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 720 });
    await shot('files-small');
  });
}
