/** Text that is already safe to put in a page. Only `html` makes it. */
export type Markup = { markup: string };
type Part = string | number | Markup | false | null | undefined | Part[];

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
/** The page is also read as XML, for the image, and XML refuses control characters. */
const escaped = (text: string) =>
  text
    .replace(/\p{Surrogate}/gu, '\ufffd')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: these are what it takes out
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"']/g, (sign) => entities[sign] ?? '');

function textOf(part: Part): string {
  if (part === false || part === null || part === undefined) return '';
  if (Array.isArray(part)) return part.map(textOf).join('');
  if (typeof part === 'object') return part.markup;
  return escaped(String(part));
}

/** Markup in which every value is shown as text, never read as markup. */
export const html = (parts: TemplateStringsArray, ...values: Part[]): Markup => ({
  markup: parts.map((part, i) => part + textOf(values[i])).join(''),
});
