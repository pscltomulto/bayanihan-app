import { test as base, type BrowserContext } from '@playwright/test';
import { stubApi, stubMapHost, stubUser } from './stub-api';

export { expect } from '@playwright/test';
export type { Locator, Page, APIRequestContext } from '@playwright/test';

export function assertNoOutsideRequests(urls: string[]) {
  if (urls.length > 0)
    throw new Error(`Requests that would leave this machine: ${urls.join(', ')}`);
}

export function assertNoUnroutedSockets(urls: string[]) {
  if (urls.length > 0) throw new Error(`WebSockets no stub answers: ${urls.join(', ')}`);
}

// No stubbed spec may reach the internet: anything outside localhost that no stub answers is refused and fails the test.
async function refuseOutside(context: BrowserContext, refused: string[]) {
  await context.route(
    (url) => url.protocol.startsWith('http') && url.hostname !== 'localhost',
    (route) => {
      refused.push(route.request().url());
      return route.abort('blockedbyclient');
    },
  );
}

// A spec that expects a socket attaches FakeReverb, whose route is registered later and so answers first.
async function refuseSockets(context: BrowserContext, refused: string[]) {
  await context.routeWebSocket(
    () => true,
    (ws) => {
      refused.push(ws.url());
      return ws.close({ code: 4000, reason: 'not stubbed' });
    },
  );
}

export const test = base.extend<{
  signedIn: boolean;
  outsideRequests: string[];
  unroutedSockets: string[];
  // A second phone in the same test, with the same refusals, the map and API stubs, and signed in.
  extraContext: () => Promise<BrowserContext>;
}>({
  signedIn: [true, { option: true }],
  // Playwright reads a fixture's dependencies from this pattern, so it must be written even when empty.
  // eslint-disable-next-line no-empty-pattern
  outsideRequests: async ({}, provide) => {
    const refused: string[] = [];
    await provide(refused);
    assertNoOutsideRequests(refused);
  },
  // eslint-disable-next-line no-empty-pattern
  unroutedSockets: async ({}, provide) => {
    const refused: string[] = [];
    await provide(refused);
    assertNoUnroutedSockets(refused);
  },
  context: async ({ context, signedIn, outsideRequests, unroutedSockets }, provide) => {
    await refuseOutside(context, outsideRequests);
    await refuseSockets(context, unroutedSockets);
    await stubMapHost(context);
    await stubApi(context, signedIn ? stubUser : null);
    await provide(context);
  },
  extraContext: async ({ browser, outsideRequests, unroutedSockets }, provide) => {
    const made: BrowserContext[] = [];
    await provide(async () => {
      const context = await browser.newContext();
      made.push(context);
      await refuseOutside(context, outsideRequests);
      await refuseSockets(context, unroutedSockets);
      await stubMapHost(context);
      await stubApi(context, stubUser);
      return context;
    });
    await Promise.all(made.map((context) => context.close()));
  },
});
