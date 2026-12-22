import { test } from '@playwright/test';
import { coreLoop } from '../support/api/coreLoop';

// I8 done when, real half in Filipino: Ana picks it on Welcome, Ben in Me → Language, and both keep
// it after signing in again (block 61). No Filipino string may fall back to English.
test('done when: the core loop in Filipino, sign-in to cash-out, axe on every screen', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  await coreLoop(browser, 'fil', 61);
});
