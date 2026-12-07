import { delay } from 'msw';
import { http } from 'msw/http';
import { afterEach, expect, test } from 'vitest';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { setCsrfToken } from './csrf';
import { ApiError } from './errors';
import { upload, uploadTiming } from './upload';

const usual = uploadTiming.timeout;
afterEach(() => {
  uploadTiming.timeout = usual;
});

test('gives up on an upload that hangs, as a lost answer the poster can retry', async () => {
  setCsrfToken('token');
  uploadTiming.timeout = 50;
  server.use(
    http.post(apiUrl('/tasks/:ulid/photos'), async () => {
      await delay('infinite');
    }),
  );
  const form = new FormData();
  form.append('photo', new File(['x'], 'photo.jpg', { type: 'image/jpeg' }));
  const error: unknown = await upload('/tasks/01JTASK000000000000000000A/photos', form).catch(
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).kind).toBe('network');
});

test('waits about a minute before giving up', () => {
  expect(uploadTiming.timeout).toBe(60_000);
});
