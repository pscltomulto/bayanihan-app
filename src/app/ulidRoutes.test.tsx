import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

let paths: string[] = [];
const record = ({ request }: { request: Request }) => {
  paths.push(new URL(request.url).pathname);
};
beforeEach(() => {
  paths = [];
  server.events.on('request:start', record);
});
afterEach(() => {
  server.events.removeListener('request:start', record);
});

test.each([
  '/tasks/not-a-task',
  '/tasks/..%2F..%2Fwallet/apply',
  '/users/01JB3X5V8Y2K4M6N8P0Q2R4S6',
])('%s is not a ULID: the page is not found and nothing is asked of the API', async (address) => {
  await renderRoute(address);
  expect(await screen.findByText('There is nothing at this address.')).toBeVisible();
  expect(paths.filter((path) => /\/(tasks|users)\//.test(path))).toEqual([]);
});

test('a ULID in lower case, as the API writes them, opens the task', async () => {
  await renderRoute('/tasks/01jb3x5v8y2k4m6n8p0q2r4s6a');
  expect(screen.queryByText('There is nothing at this address.')).toBeNull();
  await screen.findByRole('heading', { level: 1 });
  expect(paths).toContain('/api/v1/tasks/01jb3x5v8y2k4m6n8p0q2r4s6a');
});
