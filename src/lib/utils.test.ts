import { describe, expect, test } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  test('a U0 text size and a text colour are both kept', () => {
    expect(cn('text-meta', 'text-muted')).toBe('text-meta text-muted');
    expect(cn('text-muted', 'text-label')).toBe('text-muted text-label');
  });

  test('a later U0 text size replaces an earlier one', () => {
    expect(cn('text-meta', 'text-title')).toBe('text-title');
  });

  test('U0 radii replace each other and stay apart from colours', () => {
    expect(cn('rounded-card', 'rounded-control')).toBe('rounded-control');
    expect(cn('rounded-t-sheet', 'rounded-t-card')).toBe('rounded-t-card');
  });

  test('the U0 shadow is a shadow, not a colour', () => {
    expect(cn('shadow-soft', 'shadow-none')).toBe('shadow-none');
  });
});
