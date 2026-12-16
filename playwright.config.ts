import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import {
  apiDir,
  apiEnv,
  apiUrl,
  appBuildEnv,
  assertSafeTarget,
  e2eLog,
  reverb,
} from './e2e/support/api/env';

const port = 4173;
const withApi = !!process.env.E2E_API;
if (withApi) assertSafeTarget();
const apiSpecs = /[\\/]e2e[\\/]api[\\/]/;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  globalSetup: withApi ? './e2e/support/api/global-setup.ts' : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL },
      testIgnore: apiSpecs,
    },
    {
      name: 'webkit',
      // Playwright cannot route requests from a WebKit page the service worker controls (clientsClaim),
      // so after the first reload the stubbed API calls would reach the real network. The worker's own specs run in Chromium.
      use: { ...devices['Desktop Safari'], serviceWorkers: 'block' },
      testIgnore: [apiSpecs, /(screenshots|icons|offline|update|image|camera)\.spec\.ts/],
    },
    ...(withApi
      ? [
          {
            name: 'api-chromium',
            testDir: './e2e/api',
            use: {
              ...devices['Desktop Chrome'],
              channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL,
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: `npm run build && npm run preview -- --port ${port} --strictPort`,
      url: `http://localhost:${port}`,
      // An already running preview may have been built for another API, so the API run always builds its own.
      reuseExistingServer: !process.env.CI && !withApi,
      timeout: 120_000,
      env: { VITE_API_URL: apiUrl, ...appBuildEnv },
    },
    ...(withApi
      ? [
          {
            // artisan serve rebuilds the child environment from .env; Laravel's router script serves from its cwd.
            // The app logs to stderr (LOG_CHANNEL=stderr), which goes to the e2e log only this process writes.
            command: `php -S localhost:${new URL(apiUrl).port} ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php 2>> '${e2eLog}'`,
            cwd: join(apiDir, 'public'),
            env: apiEnv,
            url: `${apiUrl}/api/v1/health`,
            reuseExistingServer: false,
            timeout: 60_000,
          },
          {
            // Broadcasts, payouts and the fake provider's webhooks run here, on the test Redis database only.
            command: `php artisan queue:work redis --queue=otp,default --sleep=1 --tries=5 2>> '${e2eLog}'`,
            cwd: apiDir,
            env: apiEnv,
            reuseExistingServer: false,
          },
          {
            // The queue worker posts each broadcast to Reverb, so it must be up before the specs.
            command: `php artisan reverb:start --host=127.0.0.1 --port=${reverb.port} 2>> '${e2eLog}'`,
            cwd: apiDir,
            env: apiEnv,
            url: `http://127.0.0.1:${reverb.port}/up`,
            reuseExistingServer: false,
            timeout: 60_000,
          },
        ]
      : []),
  ],
});
