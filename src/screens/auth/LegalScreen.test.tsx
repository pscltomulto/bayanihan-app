import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, test } from 'vitest';
import { newUserExample } from '@/test/msw/fixtures';
import { ana } from '@/test/msw/me';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

describe('Legal pages', () => {
  test.each([
    ['Terms of Service', '/terms'],
    ['Privacy notice', '/privacy'],
  ])(
    'the Terms of Service and the Privacy notice open from Before you start: %s',
    async (name, path) => {
      const user = userEvent.setup();
      server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: newUserExample })));
      const { router } = await renderRoute('/start');
      await user.click(screen.getByRole('link', { name }));
      await waitFor(() => expect(router.state.location.pathname).toBe(path));
      expect(await screen.findByRole('heading', { level: 1, name })).toBeVisible();
      expect(
        screen.getByText('The full text is being finalised and will be here before launch.'),
      ).toBeVisible();
      await user.click(screen.getByRole('link', { name: 'Back' }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/start'));
    },
  );

  test('opened from Me, Back returns to Me', async () => {
    const user = userEvent.setup();
    server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: ana })));
    const { router } = await renderRoute('/me');
    await user.click(await screen.findByRole('link', { name: /^Terms and privacy/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/terms'));
    await user.click(await screen.findByRole('link', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/me'));
  });

  test('opened directly while signed in, Back goes to Me', async () => {
    const user = userEvent.setup();
    server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: ana })));
    const { router } = await renderRoute('/privacy');
    await user.click(await screen.findByRole('link', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/me'));
  });
});
