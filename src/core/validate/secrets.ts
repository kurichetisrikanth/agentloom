const known = [
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/,
  /\bglpat-[A-Za-z0-9_-]{20,}/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/,
  /\bAIza[A-Za-z0-9_-]{30,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:(?![$<{*])[^\s/@]{3,}@/i,
];
const named =
  /\b\w*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key)\w*["']?\s*[:=]\s*["']?([^\s"',;]{8,})/gi;

/** A value like `${NAME}`, `{{NAME}}` or `<your-token>` names a secret without containing it. */
const isReference = (value: string) => /^(?:\$|\{\{|<|\*|process\.env|env\.)/.test(value);

export function looksLikeSecret(text: string) {
  if (known.some((pattern) => pattern.test(text))) return true;
  // Ordinary words after "token:" are prose. Real secrets mix letters and digits.
  return [...text.matchAll(named)].some(
    ([, value = '']) => !isReference(value) && /\d/.test(value) && /[a-z]/i.test(value),
  );
}

const HIDDEN = '[hidden]';
const privateKey =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;

/** The same text without anything that looks like a secret. The words around it stay. */
export function hideSecrets(text: string) {
  if (!looksLikeSecret(text)) return text;
  let result = text.replace(privateKey, HIDDEN);
  for (const { source, flags } of known) {
    result = result.replace(new RegExp(source, `${flags}g`), HIDDEN);
  }
  result = result.replace(named, (match, value: string) =>
    looksLikeSecret(match) ? match.slice(0, -value.length) + HIDDEN : match,
  );
  // Better too little text than a secret.
  return looksLikeSecret(result) ? HIDDEN : result;
}

/** Whether any text inside a value, however deeply nested, looks like a secret. */
export function containsSecret(value: unknown): boolean {
  if (typeof value === 'string') return looksLikeSecret(value);
  if (Array.isArray(value)) return value.some(containsSecret);
  if (value && typeof value === 'object') {
    // Joined with its key, so that { "API_KEY": "abc12345" } is recognised too.
    return Object.entries(value).some(([key, inner]) =>
      typeof inner === 'string'
        ? looksLikeSecret(`${key}: ${inner}`) || looksLikeSecret(inner)
        : containsSecret(inner),
    );
  }
  return false;
}
