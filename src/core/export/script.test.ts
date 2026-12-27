// @vitest-environment node
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { compile } from '../compile/compile.ts';
import { loadFixture } from '../testing/fixtures.ts';
import { type Shell, scriptFile, scriptNames, setupScript } from './script.ts';

/** Every program that has to run the script correctly. `PWSH` can name a PowerShell elsewhere. */
const programs: [name: string, shell: Shell, command: string, args: string[]][] = [
  ['bash', 'bash', 'bash', []],
  ['zsh', 'bash', 'zsh', ['-f']],
  ['PowerShell 7', 'powershell', process.env.PWSH || 'pwsh', ['-NoProfile', '-File']],
  [
    'Windows PowerShell',
    'powershell',
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'],
  ],
];
/** CI names the programs that must be there, so a missing one is never skipped silently. */
const required = (process.env.REQUIRE_SHELLS ?? '').split(',').filter(Boolean);
const isThere = (command: string) => !spawnSync(command, ['-c', 'exit 0']).error;

const nasty = [
  `It's "quoted" and \`code\` for $5, $HOME, \${HOME}, $(whoami) and %PATH%`,
  'నమస్తే, తెలుగు పాఠం 👋 “curly” ‘single’ ‚low‛',
  `'@`,
  `'@ | Remove-Item x`,
  '’@',
  '"@',
  'AGENTLOOM_END',
  'AGENTLOOM_MARK',
  'EOF',
  '\\n \\ backslash \\',
  '!! and !history',
  '\tTab, and two spaces at the end  ',
  '',
  '# Not a comment',
  '@{ a = 1 } <# x #>',
].join('\n');

const files = [
  { path: '.github/agents/సహాయకుడు.agent.md', content: `${nasty}\n` },
  { path: `.github/skills/it's $HOME/SKILL.md`, content: `---\nname: x\n---\n${nasty}\n` },
  { path: 'AGENT-RUN-GUIDE.md', content: 'One line\n' },
  ...compile(loadFixture('feature-delivery')).files.filter(({ path }) => path.startsWith('.')),
];

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'agentloom '));
});
afterEach(() => rmSync(folder, { recursive: true }));

const written = (root: string) =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((path) => statSync(join(root, path)).isFile())
    .map((path) => path.replaceAll('\\', '/').normalize())
    .sort();

describe.each(programs)('%s', (name, shell, command, args) => {
  const available = isThere(command);
  it.runIf(required.includes(name))('is installed', () => expect(available).toBe(true));

  const run = (script = scriptFile(shell, files)) => {
    const path = join(folder, scriptNames[shell]);
    const project = join(folder, 'project');
    mkdirSync(project, { recursive: true });
    writeFileSync(path, script);
    const result = spawnSync(command, [...args, path], { cwd: project, encoding: 'utf8' });
    return { project, output: result.stdout + result.stderr };
  };

  it.runIf(available)('writes exactly the files, whatever is in them', { timeout: 60_000 }, () => {
    const { project, output } = run();
    expect(output).toContain('Done.');
    expect(written(project)).toEqual(files.map(({ path }) => path.normalize()).sort());
    for (const { path, content } of files) {
      expect(readFileSync(join(project, path), 'utf8')).toBe(content);
    }
  });

  it.runIf(available)(
    'writes nothing if one of the files already exists',
    { timeout: 60_000 },
    () => {
      const mine = join(folder, 'project', 'AGENT-RUN-GUIDE.md');
      mkdirSync(dirname(mine), { recursive: true });
      writeFileSync(mine, 'mine');
      const { project, output } = run();
      expect(output).toContain('Already exists: AGENT-RUN-GUIDE.md');
      expect(output).toContain('Nothing was written.');
      expect(written(project)).toEqual(['AGENT-RUN-GUIDE.md']);
      expect(readFileSync(mine, 'utf8')).toBe('mine');
    },
  );

  it.runIf(available && shell === 'powershell')(
    'gives the same files when the script has Windows line endings',
    { timeout: 60_000 },
    () => {
      const { project } = run(scriptFile(shell, files).replace(/\n/g, '\r\n'));
      const { path = '', content } = files[0] ?? {};
      expect(readFileSync(join(project, path), 'utf8')).toBe(content);
    },
  );

  it.runIf(available && name === 'Windows PowerShell')(
    'stops when an editor has saved the script without a byte order mark',
    { timeout: 60_000 },
    () => {
      const { project } = run(setupScript(shell, files));
      expect(existsSync(join(project, '.github'))).toBe(false);
    },
  );
});

it('marks only the PowerShell file with a byte order mark', () => {
  expect(scriptFile('powershell', files).charCodeAt(0)).toBe(0xfeff);
  expect(scriptFile('bash', files).startsWith('#!')).toBe(true);
});
