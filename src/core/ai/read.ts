import { EXAMPLE, type NumberedChange, parseChange } from './changes.ts';

/** More than any chat writes. Protects the page from a paste of something else. */
export const MAX_ANSWER = 400_000;
export const MAX_CHANGES = 200;

export type Answer = {
  /** What the AI wanted to say, such as gaps it found. Only ever shown as text. */
  notes: string[];
  changes: NumberedChange[];
  /** Changes that could not be read, in words that can be sent back to the AI. */
  problems: string[];
  /** Fields that were left out because the app has no place for them. */
  ignored: string[];
};
export type ReadResult = { ok: true; answer: Answer } | { ok: false; problem: string };

/** Where the object or list that starts here ends, or -1. Brackets inside texts do not count. */
function endOf(text: string, start: number) {
  let depth = 0;
  let inText = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inText) {
      if (char === '\\') i++;
      else if (char === '"') inText = false;
    } else if (char === '"') inText = true;
    else if (char === '{' || char === '[') depth++;
    else if ((char === '}' || char === ']') && --depth === 0) return i + 1;
  }
  return -1;
}

/** Corrects what chats often get wrong: line breaks inside a text, and a comma before a bracket. */
function repaired(text: string) {
  let result = '';
  let inText = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i] ?? '';
    if (inText) {
      if (char === '\\') result += char + (text[++i] ?? '');
      else if (char === '\n') result += '\\n';
      else if (char === '\t') result += '\\t';
      else if (char !== '\r') result += char;
      if (char === '"') inText = false;
    } else if (char === ',' && /^\s*[}\]]/.test(text.slice(i + 1, i + 200))) {
      // Left out.
    } else {
      if (char === '"') inText = true;
      result += char;
    }
  }
  return result;
}

function parse(text: string): unknown {
  for (const attempt of [text, repaired(text)]) {
    try {
      return JSON.parse(attempt);
    } catch {
      // The next attempt, or nothing.
    }
  }
  return undefined;
}

type Found = { notes: unknown; changes: unknown[]; isSingle?: boolean };

function answerIn(value: unknown): Found | null {
  if (Array.isArray(value)) {
    const isList = value.length > 0 && value.every((item) => item && typeof item.do === 'string');
    return isList ? { notes: [], changes: value } : null;
  }
  if (typeof value !== 'object' || value === null) return null;
  if ('changes' in value && Array.isArray(value.changes)) {
    return { notes: 'notes' in value ? value.notes : [], changes: value.changes };
  }
  // A single change without a list around it.
  if ('do' in value && typeof value.do === 'string') {
    return { notes: [], changes: [value], isSingle: true };
  }
  return null;
}

/** Finds the changes in an answer. There can be any text around them. */
export function readAnswer(text: string): ReadResult {
  const no = (problem: string) => ({ ok: false as const, problem });
  if (!text.trim()) return no('The answer is empty.');
  if (text.length > MAX_ANSWER) return no('This text is too long to be an answer.');
  let last = null as Found | null;
  let isBroken = false;
  let isMessage = false;
  let tries = 0;
  for (let i = 0; i < text.length && tries < 300; i++) {
    if (text[i] !== '{' && text[i] !== '[') continue;
    tries++;
    const end = endOf(text, i);
    const value = end < 0 ? undefined : parse(text.slice(i, end));
    if (value === undefined) {
      if (/"changes"\s*:|^\[\s*\{\s*"do"/.test(text.slice(i, i + 4000))) isBroken = true;
      continue;
    }
    const found = answerIn(value);
    if (found && text.slice(i, end).includes(EXAMPLE)) isMessage = true;
    else if (found?.isSingle) {
      // Part of an answer that was cut off must not look like the whole answer.
      if (!isBroken) {
        last = last?.isSingle ? { ...found, changes: [...last.changes, ...found.changes] } : found;
      }
    } else if (found) {
      // When the whole chat was pasted, the last one is the answer.
      last = found;
      isBroken = false;
    }
    i = end - 1;
  }
  if (isBroken) {
    return no('The JSON in the answer is incomplete or damaged. It may have been cut off.');
  }
  if (!last && isMessage) {
    return no(
      'This is the message from the app. Send it to the chat, then paste what the chat says.',
    );
  }
  if (!last) return no('There are no changes in this text. The answer must contain JSON.');
  if (last.changes.length > MAX_CHANGES) {
    return no(`The answer has ${last.changes.length} changes. At most ${MAX_CHANGES} can be read.`);
  }
  const notes = (Array.isArray(last.notes) ? last.notes : [last.notes]).filter(
    (note): note is string => typeof note === 'string' && note.trim() !== '',
  );
  const answer: Answer = { notes, changes: [], problems: [], ignored: [] };
  for (const [i, input] of last.changes.entries()) {
    const result = parseChange(input);
    if (result.ok) {
      answer.changes.push({ number: i + 1, change: result.change });
      if (result.ignored.length > 0) {
        answer.ignored.push(`Change ${i + 1}: ${result.ignored.join(', ')}`);
      }
    } else answer.problems.push(`Change ${i + 1}: ${result.problem}.`);
  }
  return { ok: true, answer };
}
