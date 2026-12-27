import type { Project } from '@/core/model/project';
import { downloadBlob, nameOf } from '@/storage/files';
import { loadFont, type Page, type PageTheme, PICTURE, toDocument, toDrawing } from './document';

const PICTURE_WIDTH = 1080;
/** Browsers cannot draw pictures with a longer side than this. */
const MOST = 16_000;

/** Loads a page out of sight, and waits until it is ready to be measured or printed. */
async function hiddenPage(text: string, width: number) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-20000px;top:0;border:0;width:${width}px;height:800px`;
  frame.srcdoc = text;
  await new Promise((resolve) => {
    frame.onload = resolve;
    document.body.append(frame);
  });
  await frame.contentDocument?.fonts.ready;
  return frame;
}

export async function saveHtml(project: Project, page: Page) {
  const text = toDocument(page, await loadFont());
  downloadBlob(`${nameOf(project)}-overview.html`, text, 'text/html;charset=utf-8');
}

/** Opens the print window, where every browser can also save a PDF. */
export async function printPage(page: Page) {
  const frame = await hiddenPage(toDocument(page, await loadFont(), 'light'), PICTURE_WIDTH);
  const view = frame.contentWindow;
  if (!view) return frame.remove();
  // Some browsers return from `print` at once, and need the page until the window is closed.
  view.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500));
  view.focus();
  view.print();
}

export async function savePicture(
  project: Project,
  page: Page,
  theme: PageTheme,
  diagramWidth: number,
) {
  const font = await loadFont();
  // A long workflow gets a wider picture, so its diagram can still be read.
  const width = Math.round(Math.min(2400, Math.max(PICTURE_WIDTH, diagramWidth * 0.62 + 48)));
  const text = toDocument(page, font, theme, PICTURE);
  const frame = await hiddenPage(text, width);
  const height = Math.ceil(
    frame.contentDocument?.querySelector('main')?.getBoundingClientRect().height ?? 0,
  );
  frame.remove();
  if (!height) throw new Error('The page could not be measured.');
  const image = new Image();
  const drawing = toDrawing(page, font, theme, { width, height });
  // An address with the content in it. With any other, the browser refuses to save the picture.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing)}`;
  await image.decode();
  const scale = Math.min(2, MOST / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The picture could not be made.');
  downloadBlob(`${nameOf(project)}-overview.png`, blob, 'image/png');
}
