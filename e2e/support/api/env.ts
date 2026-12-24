import { homedir, tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

export const apiUrl = process.env.E2E_API_URL ?? 'http://localhost:8000';
export const appUrl = process.env.E2E_APP_URL ?? 'http://localhost:4173';
export const apiDir = resolve(process.env.BAYANIHAN_API_DIR ?? '../bayanihan-api');
export const e2eDatabase = process.env.E2E_DB_DATABASE ?? 'bayanihan_e2e';

// Test-only Reverb app on 8081, so it never meets a developer's own Reverb (8080). The same values
// build the app, so CI's fake Reverb and the local real one are reached at one address.
export const reverb = {
  appId: 'bayanihan-e2e',
  key: 'bayanihan-e2e-key',
  secret: 'bayanihan-e2e-secret',
  host: 'localhost',
  port: 8081,
  scheme: 'http',
} as const;

export const appBuildEnv: Record<string, string> = {
  // As long as the commit id a real build carries, which Me shows and has to wrap.
  VITE_BUILD_ID: '0123456789abcdef0123456789abcdef01234567',
  VITE_REVERB_KEY: reverb.key,
  VITE_REVERB_HOST: reverb.host,
  VITE_REVERB_PORT: String(reverb.port),
  VITE_REVERB_SCHEME: reverb.scheme,
  VITE_I18N_REPORT: '1',
};

const herdBin = resolve(homedir(), 'Library/Application Support/Herd/bin');

// Only the e2e API process writes here, so reading codes from it can't race another local API.
export const e2eLog = join(apiDir, 'storage/logs/e2e.log');

// Laravel's dotenv never overwrites a variable the process already has, so these win over the API's .env.
export const apiEnv: Record<string, string> = {
  PATH: [herdBin, process.env.PATH ?? ''].join(delimiter),
  APP_ENV: 'local',
  APP_URL: apiUrl,
  DB_DATABASE: e2eDatabase,
  DB_URL: '',
  REDIS_URL: '',
  // A path that never exists: a config cached by the developer would otherwise ignore everything here.
  APP_CONFIG_CACHE: join(tmpdir(), 'bayanihan-e2e-never-cached', 'config.php'),
  // The payment provider's webhook is queued with a delay and is an HTTP call back into this API, so jobs run
  // on a worker over the test Redis database, and the PHP server answers more than one request at a time.
  QUEUE_CONNECTION: 'redis',
  PHP_CLI_SERVER_WORKERS: '4',
  PAYMENTS_LIVE: 'true',
  PAYMENTS_DRIVER: 'fake',
  FAKE_GATEWAY_WEBHOOK_SECRET: 'e2e-only-fake-gateway-secret',
  OTP_DRIVER: 'log',
  PUSH_DRIVER: 'log',
  BROADCAST_CONNECTION: 'reverb',
  REVERB_APP_ID: reverb.appId,
  REVERB_APP_KEY: reverb.key,
  REVERB_APP_SECRET: reverb.secret,
  // The API posts each broadcast to Reverb itself; 127.0.0.1 is where reverb:start listens.
  REVERB_HOST: '127.0.0.1',
  REVERB_PORT: String(reverb.port),
  REVERB_SCHEME: reverb.scheme,
  REVERB_SERVER_HOST: '127.0.0.1',
  REVERB_SERVER_PORT: String(reverb.port),
  SESSION_DRIVER: 'redis',
  CACHE_STORE: 'redis',
  REDIS_DB: '14',
  REDIS_CACHE_DB: '15',
  CACHE_PREFIX: 'e2e_',
  LOG_CHANNEL: 'stderr',
  FRONTEND_URLS: 'http://localhost:4173,http://localhost:5173',
  SESSION_SECURE_COOKIE: 'false',
};

export function assertSafeTarget(database = apiEnv.DB_DATABASE, url = apiUrl) {
  if (!database?.endsWith('_e2e')) {
    throw new Error(`Refusing to touch database "${database}": its name must end in _e2e.`);
  }
  if (new URL(url).hostname !== 'localhost') {
    throw new Error(`Refusing to run fixtures against ${url}: only a localhost API is allowed.`);
  }
}
