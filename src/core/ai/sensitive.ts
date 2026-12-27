import { looksLikeSecret } from '../validate/secrets.ts';
import { LEFT_OUT } from './changes.ts';

export type Sensitive = 'secret' | 'address';

const keyBlock =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;

const octet = '(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)';
const addresses = [
  // Private networks. Not part of a longer number, such as a version.
  new RegExp(
    `(?<![\\d.])(?:10\\.${octet}|192\\.168|172\\.(?:1[6-9]|2\\d|3[01]))\\.${octet}\\.${octet}(?![\\d.]*\\d)`,
  ),
  // Names that work only inside an organization.
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:internal|intranet|intra|corp|lan|local|localdomain|private|home\.arpa)\b(?!\.?[a-z0-9])/i,
  // A server without a domain, such as http://wiki/page. localhost is the same everywhere.
  /\bhttps?:\/\/(?:[^\s/@]+@)?(?!localhost\b)[a-z0-9-]+(?=[:/\s"')\]>]|$)/i,
  // \\server\share
  /(?<!\\)\\\\[a-z0-9][\w.-]*\\[\w$.-]+/i,
];

export const looksInternal = (text: string) => addresses.some((pattern) => pattern.test(text));

/** What in a text should not go into a chat outside the organization. */
export function sensitiveIn(text: string): Sensitive[] {
  return [
    ...(looksLikeSecret(text) ? (['secret'] as const) : []),
    ...(looksInternal(text) ? (['address'] as const) : []),
  ];
}

/** The text without the lines that hold something sensitive. */
export function withoutSensitive(text: string): string {
  const isFine = (part: string) => sensitiveIn(part).length === 0;
  if (isFine(text)) return text;
  const result = text
    .replace(keyBlock, LEFT_OUT)
    .split('\n')
    .map((line) => (isFine(line) ? line : LEFT_OUT))
    .join('\n');
  // A name on one line and its value on the next.
  return isFine(result) ? result : LEFT_OUT;
}
