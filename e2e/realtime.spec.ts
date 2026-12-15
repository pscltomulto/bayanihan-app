import type { BrowserContext, Page } from '@playwright/test';
import { detailOf, feed } from './fixtures/tasks';
import { FakeReverb } from './support/fake-reverb';
import { expect, test } from './support/test';

const api = 'http://localhost:8000';
const headers = {
  'Access-Control-Allow-Origin': 'http://localhost:4173',
  'Access-Control-Allow-Credentials': 'true',
};
const task = detailOf(feed[0]!);
const channel = `task.${task.ulid}.01JB3X5V8Y2K4M6N8P0Q2R4S6W`;

function party(role: 'poster' | 'worker', status: string) {
  return { ...task, my_role: role, status, chat_channel: channel, worker: null, work: null };
}

// Each side answers the task with its own role and counts how often the page asks for it.
async function openAs(
  context: BrowserContext,
  role: 'poster' | 'worker',
  status: { current: string },
  gets: string[],
) {
  await context.route(`${api}/api/v1/tasks/${task.ulid}*`, (route) => {
    gets.push(role);
    return route.fulfill({
      json: { data: party(role, status.current) },
      headers,
    });
  });
  await context.route(`${api}/api/broadcasting/auth`, (route) =>
    route.fulfill({
      json: { auth: 'bayanihan-e2e-key:signature' },
      headers,
    }),
  );
}

async function subscribed(hub: FakeReverb, names: string[]) {
  await expect.poll(() => hub.subscribers(`private-${channel}`).sort()).toEqual([...names].sort());
}

// Each side reads the task once more when its channel goes live; counting starts after that read.
function catchUps(hub: FakeReverb, gets: string[]) {
  const atSubscribe = new Map<string, number>();
  const count = (name: string) => gets.filter((role) => role === name).length;
  hub.onSubscribe = (name) => atSubscribe.set(name, count(name));
  return async (names: string[]) => {
    await subscribed(hub, names);
    await expect
      .poll(() => names.every((name) => count(name) === (atSubscribe.get(name) ?? -1) + 1))
      .toBe(true);
  };
}

test('a system message on the channel makes both open task pages show the new status', async ({
  extraContext,
}) => {
  const hub = new FakeReverb();
  const status = { current: 'assigned' };
  const gets: string[] = [];
  const live = catchUps(hub, gets);
  const pages: Page[] = [];
  for (const role of ['poster', 'worker'] as const) {
    const context = await extraContext();
    await hub.attach(context, role);
    await openAs(context, role, status, gets);
    const page = await context.newPage();
    await page.goto(`/tasks/${task.ulid}`);
    await expect(page.getByRole('heading', { level: 2, name: task.title })).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toContainText('Picked');
    pages.push(page);
  }
  await live(['poster', 'worker']);
  const before = gets.length;

  status.current = 'in_progress';
  hub.broadcast(`private-${channel}`, 'message.sent', {
    ulid: '01JC4MSG00000000000000M001',
    from: 'system',
    type: 'system',
    body: 'Ben started the task.',
    image_url: null,
    created_at: '2027-01-15T01:00:00Z',
  });
  await expect.poll(() => gets.slice(before).sort()).toEqual(['poster', 'worker']);
  for (const page of pages) {
    await expect(page.locator('[aria-current="step"]')).toContainText('Started');
  }
});

test('a text message does not refetch the task', async ({ extraContext }) => {
  const hub = new FakeReverb();
  const gets: string[] = [];
  const live = catchUps(hub, gets);
  const context = await extraContext();
  await hub.attach(context, 'worker');
  await openAs(context, 'worker', { current: 'assigned' }, gets);
  const page = await context.newPage();
  await page.goto(`/tasks/${task.ulid}`);
  await live(['worker']);
  const before = gets.length;
  hub.broadcast(`private-${channel}`, 'message.sent', {
    ulid: '01JC4MSG00000000000000M002',
    from: 'poster',
    type: 'text',
    body: 'Nasa gate na po ba kayo?',
    image_url: null,
    created_at: '2027-01-15T01:00:00Z',
  });
  await page.waitForTimeout(500);
  expect(gets.length).toBe(before);
});

test('while the socket is down the task page checks every 15 s, and stops once it is back', async ({
  extraContext,
}) => {
  const hub = new FakeReverb();
  const gets: string[] = [];
  const caughtUp = catchUps(hub, gets);
  const context = await extraContext();
  await hub.attach(context, 'worker');
  await openAs(context, 'worker', { current: 'in_progress' }, gets);
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(`/tasks/${task.ulid}`);
  await caughtUp(['worker']);

  const live = gets.length;
  await page.clock.runFor(31_000);
  expect(gets.length, 'no polling while live').toBe(live);

  await hub.drop();
  await page.clock.runFor(15_500);
  await expect.poll(() => gets.length).toBeGreaterThan(live);
  const polled = gets.length;
  await page.clock.runFor(15_000);
  await expect.poll(() => gets.length).toBeGreaterThan(polled);

  let atLive = -1;
  hub.onSubscribe = () => {
    atLive = gets.length;
  };
  hub.restore();
  await page.clock.runFor(60_000);
  await subscribed(hub, ['worker']);
  await expect.poll(() => gets.length, 'one catch-up read once live again').toBe(atLive + 1);
  const back = gets.length;
  await page.clock.runFor(31_000);
  expect(gets.length, 'polling stops once live again').toBe(back);
});
