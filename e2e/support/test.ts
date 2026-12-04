import { test as base, type BrowserContext } from '@playwright/test';
import { stubApi, stubMapHost, stubUser } from './stub-api';

export { expect } from '@playwright/test';
export type { Locator, Page, APIRequestContext } from '@playwright/test';

export function assertNoOutsideRequests(urls: string[]) {
  if (urls.length > 0)
    throw new Error(`Requests that would leave this machine: ${urls.join(', ')}`);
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

export const test = base.extend<{ signedIn: boolean; outsideRequests: string[] }>({
  signedIn: [true, { option: true }],
  // Playwright reads a fixture's dependencies from this pattern, so it must be written even when empty.
  // eslint-disable-next-line no-empty-pattern
  outsideRequests: async ({}, provide) => {
    const refused: string[] = [];
    await provide(refused);
    assertNoOutsideRequests(refused);
  },
  context: async ({ context, signedIn, outsideRequests }, provide) => {
    await refuseOutside(context, outsideRequests);
    await stubMapHost(context);
    await stubApi(context, signedIn ? stubUser : null);
    await provide(context);
  },
});
