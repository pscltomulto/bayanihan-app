import { assertNoOutsideRequests, expect, test } from './support/test';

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
