/** Usage: npm run compile -- <project.json> <empty output folder> */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { compile } from '../src/core/compile/compile.ts';
import { parseProject } from '../src/core/model/parse.ts';

function fail(...messages: string[]): never {
  for (const message of messages) console.error(message);
  process.exit(1);
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`Cannot read ${path}: ${error instanceof Error ? error.message : error}`);
  }
}

const [input, output] = process.argv.slice(2);
if (!input || !output) fail('Usage: npm run compile -- <project.json> <empty output folder>');
if (existsSync(output) && readdirSync(output).length > 0) {
  fail(`${output} is not empty. Choose a new folder, so nothing is overwritten.`);
}
const parsed = parseProject(readJson(input));
if (!parsed.ok) fail(`${input} is not a valid project:`, ...parsed.errors);

const { files, problems } = compile(parsed.project);
for (const { id, level, message } of problems) console.error(`${level} ${id}: ${message}`);
if (files.length === 0) fail('Nothing was written.');
for (const { path, content } of files) {
  const target = join(output, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
  console.log(target);
}
