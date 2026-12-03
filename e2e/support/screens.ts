import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from './test';
import { stubUser } from './stub-api';

export const api = 'http://localhost:8000/api/v1';

export const frames = [
  { width: 360, height: 760 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

export const cors = {
  'Access-Control-Allow-Origin': 'http://localhost:4173',
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Expose-Headers': 'Retry-After',
};

export async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(results.violations).toEqual([]);
}

export async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `test-results/shots/u1-${name}.png` });
}

export async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

export function answer(page: Page, method: string, path: string, status: number, json: unknown) {
  return page.route(`${api}${path}`, (route) =>
    route.request().method() === method
      ? route.fulfill({ status, json, headers: cors })
      : route.fallback(),
  );
}

export function asUser(page: Page, overrides: Record<string, unknown>) {
  return answer(page, 'GET', '/me', 200, { data: { ...stubUser, ...overrides } });
}

export const tier0 = {
  display_name: null,
  bio: null,
  barangay: null,
  tier: 0,
  profile_complete: false,
  missing: ['display_name', 'photo', 'barangay', 'bio'],
  can_post: false,
  post_blocked_reason: 'tier_too_low',
};
