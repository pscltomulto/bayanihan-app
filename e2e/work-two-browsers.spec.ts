import type { BrowserContext, Page, Route } from '@playwright/test';
import { detailOf, feed } from './fixtures/tasks';
import { FakeReverb } from './support/fake-reverb';
import { expect, test } from './support/test';

// Done when (stubbed half): two phones on one fake Reverb follow start → proof with the chat live
// both ways. The real-API half is e2e/api/work-done.spec.ts.
const api = 'http://localhost:8000';
const headers = {
  'Access-Control-Allow-Origin': 'http://localhost:4173',
  'Access-Control-Allow-Credentials': 'true',
};
const base = detailOf(feed[0]!);
const ana = { ...base.poster, display_name: 'Ana R.' };
const ben = {
  ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6W',
  display_name: 'Ben S.',
  photo_url: null,
  verified: true,
  rating_avg: '4.8',
  rating_count: 12,
};
const channel = `task.${base.ulid}.${ben.ulid}`;
const location = { lat: 9.33681, lng: 123.30542, landmark: 'Asul na gate', address_text: null };

type Message = {
  ulid: string;
  from: string;
  type: string;
  body: string;
  image_url: null;
  created_at: string;
};

class World {
  status = 'assigned';
  messages: Message[] = [];
  private n = 0;
  constructor(private hub: FakeReverb) {}

  task(role: 'poster' | 'worker') {
    const stamps =
      this.status === 'assigned'
        ? {}
        : this.status === 'in_progress'
          ? { started_at: '2027-01-15T00:00:00Z' }
          : {
              started_at: '2027-01-15T00:00:00Z',
              proof_submitted_at: '2027-01-15T02:00:00Z',
              auto_release_at: '2027-01-16T02:00:00Z',
            };
    return {
      ...base,
      status: this.status,
      my_role: role,
      poster: ana,
      worker: ben,
      chat_channel: channel,
      location,
      work: { note: null, before_photos: [], after_photos: [] },
      cancel_request: null,
      dispute: null,
      my_application: null,
      ...(role === 'poster'
        ? {
            moderation: 'clean',
            applications_closed_reason: 'accepted',
            reopen_count: 0,
            checkin: { start_distance_m: 30, proof_distance_m: null, flagged: false },
            no_start_cancel_at: null,
            cancel_reason: null,
            cancelled_at: null,
          }
        : {}),
      ...stamps,
    };
  }

  say(from: string, type: string, body: string) {
    this.n += 1;
    const message: Message = {
      ulid: `01JC4MSG000000000000000${String(this.n).padStart(3, '0')}`,
      from,
      type,
      body,
      image_url: null,
      created_at: new Date().toISOString(),
    };
    this.messages.unshift(message);
    this.hub.broadcast(`private-${channel}`, 'message.sent', message);
    return message;
  }
}

async function phoneOf(
  context: BrowserContext,
  hub: FakeReverb,
  world: World,
  role: 'poster' | 'worker',
): Promise<Page> {
  await hub.attach(context, role);
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, json: body, headers });
  await context.route(`${api}/api/broadcasting/auth`, (route) =>
    json(route, { auth: 'bayanihan-e2e-key:signature' }),
  );
  await context.route(new RegExp(`${api}/api/v1/tasks/${base.ulid}(\\?.*)?$`), (route) =>
    json(route, { data: world.task(role) }),
  );
  await context.route(new RegExp(`${api}/api/v1/tasks/${base.ulid}/messages(\\?.*)?$`), (route) => {
    if (route.request().method() === 'POST') {
      const { body } = route.request().postDataJSON() as { body: string };
      return json(route, { data: world.say(role, 'text', body) }, 201);
    }
    return json(route, {
      data: world.messages,
      meta: { next_cursor: null, unread_count: 0, locked_at: null },
    });
  });
  await context.route(`${api}/api/v1/tasks/${base.ulid}/messages/read`, (route) =>
    json(route, { data: { unread_count: 0 } }),
  );
  await context.route(`${api}/api/v1/tasks/${base.ulid}/start`, (route) => {
    world.status = 'in_progress';
    world.say('system', 'system', 'Ben started the task.');
    return json(route, { data: world.task(role) });
  });
  await context.route(`${api}/api/v1/tasks/${base.ulid}/proof`, (route) => {
    world.status = 'proof_submitted';
    world.say('system', 'system', 'Ben sent photos of the work.');
    return json(route, { data: world.task(role) });
  });
  const page = await context.newPage();
  await page.goto(`/tasks/${base.ulid}`);
  return page;
}

const step = (page: Page) => page.locator('[aria-current="step"]');

test('two phones follow start and proof, with the chat live both ways', async ({
  extraContext,
}) => {
  const hub = new FakeReverb();
  const world = new World(hub);
  const worker = await phoneOf(await extraContext(), hub, world, 'worker');
  const poster = await phoneOf(await extraContext(), hub, world, 'poster');
  await expect(step(worker)).toContainText('Picked');
  await expect(step(poster)).toContainText('Picked');
  await expect
    .poll(() => hub.subscribers(`private-${channel}`).sort())
    .toEqual(['poster', 'worker']);

  await worker.getByRole('button', { name: 'Start task' }).click();
  await worker.getByRole('dialog').getByRole('button', { name: 'Start task' }).click();
  await expect(step(worker)).toContainText('Started');
  await expect(step(poster)).toContainText('Started');

  await poster.goto(`/tasks/${base.ulid}/chat`);
  await worker.goto(`/tasks/${base.ulid}/chat`);
  await expect
    .poll(() => hub.subscribers(`private-${channel}`).sort())
    .toEqual(['poster', 'worker']);
  await worker.getByLabel('Message Ana').fill('Nasa gate na po ako');
  await worker.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(poster.getByText('Nasa gate na po ako')).toBeVisible();
  await poster.getByLabel('Message Ben').fill('Sige, bababa ako');
  await poster.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(worker.getByText('Sige, bababa ako')).toBeVisible();

  await worker.goto(`/tasks/${base.ulid}/proof`);
  await worker.getByLabel(/^Add a photo/).setInputFiles({
    name: 'after.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(
      '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
      'base64',
    ),
  });
  await expect(worker.getByRole('img', { name: 'Photo 1' })).toBeVisible();
  await worker.getByRole('button', { name: 'Send report' }).click();
  await expect(step(worker)).toContainText('Work sent');
  await expect(poster.getByText('Ben sent photos of the work.')).toBeVisible();
  await poster.goto(`/tasks/${base.ulid}`);
  await expect(step(poster)).toContainText('Work sent');
  await expect(poster.getByRole('button', { name: 'Confirm and pay Ben' })).toBeVisible();
});
