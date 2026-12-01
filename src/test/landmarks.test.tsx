import { screen, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { renderRoute } from './renderRoute';

describe('landmarks', () => {
  test('the bell sits in a banner before main, and the screen heading is inside main', async () => {
    await renderRoute('/wallet');
    const banner = screen.getByRole('banner');
    const main = screen.getByRole('main');
    expect(within(banner).getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(main.contains(banner)).toBe(false);
    expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(main).getByRole('heading', { level: 1, name: 'Wallet' })).toBeInTheDocument();
  });
});
