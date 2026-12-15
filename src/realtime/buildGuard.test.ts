import { expect, test } from 'vitest';
import { reverbBuildProblem } from './buildGuard';

test('a production build refuses a Reverb key over plain http to a real host', () => {
  expect(
    reverbBuildProblem({
      VITE_REVERB_KEY: 'k',
      VITE_REVERB_HOST: 'ws.bayanihan.example',
      VITE_REVERB_SCHEME: 'http',
    }),
  ).toMatch(/must use https/);
});

test('https, no key, or a local test host are fine', () => {
  const host = 'ws.bayanihan.example';
  expect(
    reverbBuildProblem({
      VITE_REVERB_KEY: 'k',
      VITE_REVERB_HOST: host,
      VITE_REVERB_SCHEME: 'https',
    }),
  ).toBeNull();
  expect(reverbBuildProblem({ VITE_REVERB_HOST: host, VITE_REVERB_SCHEME: 'http' })).toBeNull();
  for (const local of ['localhost', '127.0.0.1', 'app.localhost', 'reverb.test']) {
    expect(
      reverbBuildProblem({
        VITE_REVERB_KEY: 'k',
        VITE_REVERB_HOST: local,
        VITE_REVERB_SCHEME: 'http',
      }),
    ).toBeNull();
  }
});
