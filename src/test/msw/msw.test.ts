import { describe, expect, test } from 'vitest';
import { meExample } from './fixtures';
import { apiUrl } from './handlers';
import { takeUnhandledRequests } from './server';

describe('the API stand-in', () => {
  test('answers GET /me with the openapi example', async () => {
    const response = await fetch(apiUrl('/me'), { credentials: 'include' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: meExample });
  });

  test('refuses a request no handler describes and reports it, so the test fails', async () => {
    await expect(fetch(apiUrl('/nowhere'))).rejects.toThrow();
    expect(takeUnhandledRequests()).toEqual([`GET ${apiUrl('/nowhere')}`]);
  });
});
