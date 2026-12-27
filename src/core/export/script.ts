import type { OutputFile } from '../problems.ts';

export type Shell = 'powershell' | 'bash';

/** A word that starts with `base` and is not in any of the texts. */
function unusedWord(base: string, texts: string[]) {
  let word = base;
  for (let n = 2; texts.some((text) => text.includes(word)); n++) word = `${base}_${n}`;
  return word;
}

const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');

/**
 * Creates the files below the current folder. If any of them exists, it says which and writes
 * nothing. Everything runs in a subshell, so pasting it into a terminal cannot close the terminal.
 */
function bash(files: OutputFile[]) {
  const quoted = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;
  const end = unusedWord(
    'AGENTLOOM_END',
    files.map((file) => file.content),
  );
  const write = files.flatMap(({ path, content }) => {
    const folder = folderOf(path);
    return [
      '',
      ...(folder ? [`mkdir -p ${quoted(folder)}`] : []),
      `cat > ${quoted(path)} <<'${end}'`,
      `${content.replace(/\n$/, '')}\n${end}`,
      `echo ${quoted(`Created ${path}`)}`,
    ];
  });
  return `${[
    '#!/usr/bin/env bash',
    '# Run this in the root folder of your project: bash agentloom-setup.sh',
    '# It creates new files only. If one of them already exists, nothing is written.',
    '(',
    // `-C` also refuses to overwrite a file that appears while the script runs.
    'set -euC',
    'found=0',
    `for file in ${files.map(({ path }) => quoted(path)).join(' ')}; do`,
    '  if [ -e "$file" ] || [ -L "$file" ]; then echo "Already exists: $file" >&2; found=1; fi',
    'done',
    'if [ "$found" = 1 ]; then echo "Nothing was written." >&2; exit 1; fi',
    ...write,
    '',
    `echo 'Done. Next, read AGENT-RUN-GUIDE.md.'`,
    ')',
  ].join('\n')}\n`;
}

/** PowerShell also reads these as a single quote. */
const psQuotes = `'\u2018\u2019\u201a\u201b`;

/** The same for Windows PowerShell 5.1 and PowerShell 7. */
function powershell(files: OutputFile[]) {
  const quoted = (text: string) => `'${text.replace(new RegExp(`[${psQuotes}]`, 'g'), '$&$&')}'`;
  // A line that starts with '@ would end the text too early, so it gets a mark that is removed later.
  const ending = new RegExp(`^(?=[${psQuotes}]@)`, 'gm');
  const mark = unusedWord(
    'AGENTLOOM_MARK',
    files.map((file) => file.content),
  );
  const paths = files.map(({ path }) => `  ${quoted(path)}`).join(',\n');
  const write = files.flatMap(({ path, content }) => [
    '',
    `Add-NewFile ${quoted(path)} @'`,
    `${content.replace(/\n$/, '').replace(ending, mark)}\n'@`,
  ]);
  return `${[
    '# Run this in the root folder of your project: .\\agentloom-setup.ps1',
    '# It creates new files only. If one of them already exists, nothing is written.',
    '& {',
    `$ErrorActionPreference = 'Stop'`,
    // Windows PowerShell reads a file without a byte order mark as if it were not UTF-8.
    `if ('\u00e9'.Length -ne 1) { Write-Host 'Nothing was written. Save this script as "UTF-8 with BOM" and run it again.'; return }`,
    '$root = (Get-Location).ProviderPath',
    '$paths = @(',
    paths,
    ')',
    '$found = @($paths | Where-Object { Test-Path -LiteralPath (Join-Path $root $_) })',
    'if ($found.Count -gt 0) {',
    '  $found | ForEach-Object { Write-Host "Already exists: $_" }',
    `  Write-Host 'Nothing was written.'`,
    '  return',
    '}',
    'function Add-NewFile([string]$path, [string]$text) {',
    '  $full = Join-Path $root $path',
    '  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($full))',
    `  $text = $text.Replace("\`r\`n", "\`n").Replace('${mark}', '') + "\`n"`,
    '  $bytes = (New-Object Text.UTF8Encoding $false).GetBytes($text)',
    // CreateNew fails if the file has appeared in the meantime.
    '  $stream = [IO.File]::Open($full, [IO.FileMode]::CreateNew)',
    '  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }',
    '  Write-Host "Created $path"',
    '}',
    ...write,
    '',
    `Write-Host 'Done. Next, read AGENT-RUN-GUIDE.md.'`,
    '}',
  ].join('\n')}\n`;
}

/** A script that creates the files and never overwrites one. Every file ends with a line break. */
export const setupScript = (shell: Shell, files: OutputFile[]) =>
  shell === 'bash' ? bash(files) : powershell(files);

export const scriptNames: Record<Shell, string> = {
  powershell: 'agentloom-setup.ps1',
  bash: 'agentloom-setup.sh',
};

/** The script as a file. PowerShell needs the byte order mark to read other alphabets correctly. */
export const scriptFile = (shell: Shell, files: OutputFile[]) =>
  `${shell === 'powershell' ? '\ufeff' : ''}${setupScript(shell, files)}`;
