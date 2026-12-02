import { test as base } from '@playwright/test';
import { stubApi, stubUser } from './stub-api';

export { expect } from '@playwright/test';
export type { Locator, Page, APIRequestContext } from '@playwright/test';

export const test = base.extend<{ signedIn: boolean }>({
  signedIn: [true, { option: true }],
  context: async ({ context, signedIn }, provide) => {
    await stubApi(context, signedIn ? stubUser : null);
    await provide(context);
  },
});
