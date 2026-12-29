import { expect, it } from 'vitest';
import { cn } from './utils';

it('keeps a text size beside a text colour, and lets the last size or corner win', () => {
  expect(cn('text-note text-muted')).toBe('text-note text-muted');
  expect(cn('text-note', 'text-body')).toBe('text-body');
  expect(cn('rounded-control', 'rounded-pill')).toBe('rounded-pill');
});
