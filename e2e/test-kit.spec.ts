import { assertNoOutsideRequests, assertNoUnroutedSockets, expect, test } from './support/test';
import { FakeReverb } from './support/fake-reverb';

test('a request to the map host that no stub answers is refused and fails the test', async ({
  page,
  outsideRequests,
}) => {
  await page.goto('/');
  const style = await page.evaluate(
    async () =>
      (await (await fetch('https://tiles.openfreemap.org/styles/positron')).json()) as unknown,
  );
  expect(style).toMatchObject({ version: 8, sources: {} });

  const reached = await page.evaluate(async () => {
    try {
      await fetch('https://tiles.openfreemap.org/not-a-stubbed-path');
      return true;
    } catch {
      return false;
    }
  });
  expect(reached).toBe(false);
  expect(outsideRequests).toEqual(['https://tiles.openfreemap.org/not-a-stubbed-path']);
  expect(() => assertNoOutsideRequests(outsideRequests)).toThrow(/would leave this machine/);
  // Emptied only because this test is about the check itself; every other test ends with the check.
  outsideRequests.length = 0;
});

test('any other host is refused too', async ({ page, outsideRequests }) => {
  await page.goto('/');
  const reached = await page.evaluate(async () =>
    fetch('https://example.com/').then(
      () => true,
      () => false,
    ),
  );
  expect(reached).toBe(false);
  expect(outsideRequests).toEqual(['https://example.com/']);
  outsideRequests.length = 0;
});

test('a WebSocket no stub answers is refused and fails the test', async ({
  page,
  unroutedSockets,
}) => {
  await page.goto('/');
  const closed = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const socket = new WebSocket('ws://localhost:8081/app/anything');
        socket.addEventListener('close', (event) => resolve(event.code));
      }),
  );
  expect(closed).toBe(4000);
  expect(unroutedSockets).toEqual(['ws://localhost:8081/app/anything']);
  expect(() => assertNoUnroutedSockets(unroutedSockets)).toThrow(/no stub answers/);
  unroutedSockets.length = 0;
});

test('the fake Reverb speaks the Pusher handshake, checks the auth and relays events to subscribers', async ({
  extraContext,
}) => {
  const hub = new FakeReverb();
  const contexts = await Promise.all([extraContext(), extraContext()]);
  const pages = await Promise.all(
    contexts.map(async (context, index) => {
      await hub.attach(context, index === 0 ? 'ana' : 'ben');
      const page = await context.newPage();
      await page.goto('about:blank');
      return page;
    }),
  );
  const channel = 'private-task.01JC4TASK0CA1NDAGAN0000T01.01JC4BEN0S0RA0000000000BN1';
  const listen = (auth: string) =>
    `new Promise((resolve) => {
      const events = [];
      const socket = new WebSocket('ws://localhost:8081/app/bayanihan-e2e-key?protocol=7');
      window.__events = events;
      socket.addEventListener('message', (message) => {
        const frame = JSON.parse(message.data);
        events.push(frame.event);
        if (frame.event === 'pusher:connection_established')
          socket.send(JSON.stringify({ event: 'pusher:subscribe', data: { channel: '${channel}', auth: '${auth}' } }));
        if (frame.event === 'pusher_internal:subscription_succeeded' || frame.event === 'pusher:error') resolve(frame.event);
        if (frame.event === 'message.sent') window.__payload = JSON.parse(frame.data);
      });
    })`;
  expect(await pages[0]!.evaluate(listen('bayanihan-e2e-key:signature'))).toBe(
    'pusher_internal:subscription_succeeded',
  );
  expect(await pages[1]!.evaluate(listen('someone-else:signature'))).toBe('pusher:error');
  expect(hub.subscribers(channel)).toEqual(['ana']);

  hub.broadcast(channel, 'message.sent', { ulid: 'x', from: 'worker', body: 'Nasa gate na po' });
  await expect
    .poll(() => pages[0]!.evaluate(() => (window as unknown as { __payload?: unknown }).__payload))
    .toEqual({ ulid: 'x', from: 'worker', body: 'Nasa gate na po' });
  expect(
    await pages[1]!.evaluate(() => (window as unknown as { __payload?: unknown }).__payload),
  ).toBeUndefined();
});
