import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** The sizes and corners of index.css. Without them, a text size would look like a text colour. */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['body', 'caption', 'note', 'label', 'lead', 'heading'],
      radius: ['control', 'pill'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}
