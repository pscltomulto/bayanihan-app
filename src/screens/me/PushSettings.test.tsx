import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, expect, test, vi } from 'vitest';
import { apiUrl } from '@/test/msw/handlers';
import { ben } from '@/test/msw/me';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('push is Coming soon: no permission prompt, no subscription, no device sent', async () => {
  const requestPermission = vi.fn(() => Promise.resolve('granted' as NotificationPermission));
  const subscribe = vi.fn();
  vi.stubGlobal(
    'Notification',
    Object.assign(function () {}, { permission: 'default', requestPermission }),
  );
  vi.stubGlobal(
    'PushManager',
    Object.assign(function () {}, { prototype: { subscribe } }),
  );
  const devices = vi.fn();
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json({ data: ben })),
    http.all(apiUrl('/me/devices'), () => {
      devices();
      return HttpResponse.json({}, { status: 403 });
    }),
  );
  await renderRoute('/me/notifications');
  expect(await screen.findByRole('heading', { name: 'Notifications' })).toBeVisible();
  const push = screen.getByRole('region', { name: 'Push notifications' });
  expect(push).toHaveTextContent('Coming soon on the web app');
  expect(push).toHaveTextContent(
    'We can’t send notices to your phone’s lock screen yet. Until then, the bell shows everything, and the number on it updates when you open the app.',
  );
  expect(screen.getByRole('switch', { name: 'Push notifications' })).toBeDisabled();
  expect(screen.getByRole('switch', { name: 'Push notifications' })).not.toBeChecked();
  const inApp = screen.getByRole('region', { name: 'In the app' });
  expect(inApp).toHaveTextContent('Notification listAlways on. Open it with the bell.');
  expect(screen.getByRole('link', { name: /Notification list/ })).toHaveAttribute(
    'href',
    '/notifications',
  );
  expect(requestPermission).not.toHaveBeenCalled();
  expect(subscribe).not.toHaveBeenCalled();
  expect(devices).not.toHaveBeenCalled();
});
