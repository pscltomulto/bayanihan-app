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

function e164(local: string) {
  return `+63${local.slice(1)}`;
}

// A finished tier-1 profile, so a sign-in with this number lands on Browse.
export function createCompleteUser(local: string) {
  tinker(
    `App\\Models\\User::factory()->tier1()->create(['phone' => '${e164(local)}', 'bio' => 'Helps with errands.', 'photo_path' => 'users/e2e.jpg', 'language' => 'en']);`,
  );
}

export function expireLatestCode(local: string) {
  tinker(
    `App\\Models\\OtpCode::query()->where('phone', '${e164(local)}')->latest('id')->firstOrFail()->forceFill(['expires_at' => now()->subSecond()])->save();`,
  );
}

// No service closes an account yet (decision 0011 "Later"), so this is a plain model update.
export function closeAccount(local: string) {
  tinker(
    `App\\Models\\User::query()->where('phone', '${e164(local)}')->firstOrFail()->forceFill(['status' => 'closed'])->save();`,
  );
}
