import { homedir } from 'node:os';
import { delimiter, resolve } from 'node:path';

export const apiUrl = process.env.E2E_API_URL ?? 'http://localhost:8000';
export const appUrl = process.env.E2E_APP_URL ?? 'http://localhost:4173';
export const apiDir = resolve(process.env.BAYANIHAN_API_DIR ?? '../bayanihan-api');
export const e2eDatabase = process.env.E2E_DB_DATABASE ?? 'bayanihan_e2e';

const herdBin = resolve(homedir(), 'Library/Application Support/Herd/bin');

// Laravel's dotenv never overwrites a variable the process already has, so these win over the API's .env.
export const apiEnv: Record<string, string> = {
  PATH: [herdBin, process.env.PATH ?? ''].join(delimiter),
  APP_ENV: 'local',
  APP_URL: apiUrl,
  DB_DATABASE: e2eDatabase,
  QUEUE_CONNECTION: 'sync',
  OTP_DRIVER: 'log',
  PUSH_DRIVER: 'log',
  BROADCAST_CONNECTION: 'log',
  SESSION_DRIVER: 'redis',
  CACHE_STORE: 'redis',
  REDIS_DB: '14',
  REDIS_CACHE_DB: '15',
  CACHE_PREFIX: 'e2e_',
  LOG_CHANNEL: 'single',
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
