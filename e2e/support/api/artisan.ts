import { spawnSync } from 'node:child_process';
import { apiDir, apiEnv, assertSafeTarget } from './env';

export function artisan(args: string[], env: Record<string, string> = apiEnv) {
  assertSafeTarget(env.DB_DATABASE);
  const result = spawnSync('php', ['artisan', ...args, '--no-interaction'], {
    cwd: apiDir,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`php artisan ${args[0]} failed:\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout;
}

export function tinker(php: string) {
  return artisan(['tinker', '--execute', php]);
}

export function resetRateLimits() {
  artisan(['cache:clear']);
}
