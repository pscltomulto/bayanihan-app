import { test } from '@playwright/test';
import { coreLoop } from '../support/api/coreLoop';

// I8 done when, real half in English: two new phones through the whole U9 loop (block 60).
test('done when: the core loop in English, sign-in to cash-out, axe on every screen', async ({
  browser,
}) => {
  test.setTimeout(360_000);
  await coreLoop(browser, 'en', 60);
});
