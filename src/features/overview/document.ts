import fontUrl from '@/assets/fonts/instrument-sans.woff2?url';
import { html } from '@/core/overview/markup';
import type { Palette } from '@/state/ui';
import themes from '@/styles/themes.css?raw';
import tokens from '@/styles/tokens.css?raw';
import rules from './page.css?raw';

export type Page = { title: string; body: string };
export type PageTheme = 'light' | 'dark';
/** The class of a page that becomes a picture. */
export const PICTURE = 'page picture';

const dark = /:is\(:root, \.swatch\)\[data-theme="dark"\] \{([\s\S]*?)\n\}/.exec(tokens)?.[1] ?? '';
/** Without a chosen theme, the page follows the device it is opened on. */
const system = `@media (prefers-color-scheme: dark) {:root:not([data-theme]) {${dark}}}`;

let font: Promise<string> | null = null;
/** The typeface as text, so the page needs nothing else. Without it the page uses a system one. */
export function loadFont() {
  font ??= fetch(fontUrl)
    .then((response) => (response.ok ? response.blob() : Promise.reject(new Error('No font'))))
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).replace(/^[^,]*,/, ''));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        }),
    )
    .then(
      (data) =>
        `@font-face {font-family: "Instrument Sans"; font-weight: 400 700; src: url("data:font/woff2;base64,${data}") format("woff2");}`,
    )
    .catch(() => {
      font = null;
      return '';
    });
  return font;
}

const styles = (fontRule: string) => [fontRule, tokens, system, rules].join('\n');
const attribute = (theme?: PageTheme) => (theme ? ` data-theme="${theme}"` : '');

/** The page inside the app, in the colour theme of the app. What is saved always has the Clear one. */
export const toScreen = (page: Page, fontRule: string, theme: PageTheme, palette: Palette) =>
  toDocument(page, `${fontRule}\n${themes}`, theme).replace(
    '<html ',
    `<html data-palette="${palette}" `,
  );

/** One file with everything in it. The policy stops a browser from loading anything else. */
export function toDocument(page: Page, fontRule: string, theme?: PageTheme, look = 'page') {
  return `<!doctype html>
<html lang="en"${attribute(theme)}>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html`${page.title}`.markup}</title>
<style>
${styles(fontRule)}
</style>
</head>
<body><main class="${look}">${page.body}</main></body>
</html>
`;
}

/** The page inside a drawing, which a browser can turn into a picture. */
export function toDrawing(
  page: Page,
  fontRule: string,
  theme: PageTheme,
  size: { width: number; height: number },
) {
  const { width, height } = size;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"${attribute(theme)}><style><![CDATA[${styles(fontRule)}]]></style><foreignObject width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml" class="${PICTURE}">${page.body}</div></foreignObject></svg>`;
}
