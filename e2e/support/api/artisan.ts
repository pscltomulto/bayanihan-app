import { spawnSync } from 'node:child_process';
import { apiDir, apiEnv, assertSafeTarget } from './env';

export type ReportedTarget = {
  database: string;
  redis: string;
  cache: string;
  configCached: boolean;
};

export function assertReportedTarget(target: ReportedTarget) {
  const problems = [
    !target.database.endsWith('_e2e') && `database "${target.database}" does not end in _e2e`,
    target.redis !== '14' && `Redis database ${target.redis} is not 14`,
    target.cache !== '15' && `Redis cache database ${target.cache} is not 15`,
    target.configCached && 'the configuration is cached',
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(`Refusing to reset the API: Laravel reports ${problems.join('; ')}.`);
  }
}

function run(args: string[], env: Record<string, string>) {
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

export function reportedTarget(env: Record<string, string> = apiEnv): ReportedTarget {
  const out = run(
    [
      'tinker',
      '--execute',
      "echo PHP_EOL.json_encode([DB::connection()->getDatabaseName(), (string) config('database.redis.default.database'), (string) config('database.redis.cache.database'), app()->configurationIsCached()]);",
    ],
    env,
  );
  const [database, redis, cache, configCached] = JSON.parse(out.trim().split('\n').at(-1)!) as [
    string,
    string,
    string,
    boolean,
  ];
  return { database, redis, cache, configCached };
}

let verified = false;

// Asks Laravel itself which database and Redis databases it would touch, once per process.
export function artisan(args: string[], env: Record<string, string> = apiEnv) {
  assertSafeTarget(env.DB_DATABASE);
  if (!verified || env !== apiEnv) {
    assertReportedTarget(reportedTarget(env));
    if (env === apiEnv) verified = true;
  }
  return run(args, env);
}

export function tinker(php: string, env: Record<string, string> = apiEnv) {
  return artisan(['tinker', '--execute', php], env);
}

// Runs PHP whose last statement echoes JSON on its own line, and returns it parsed.
export function tinkerJson<T>(php: string, env: Record<string, string> = apiEnv): T {
  const out = tinker(`${php} echo PHP_EOL.json_encode($result);`, env);
  return JSON.parse(out.trim().split('\n').at(-1)!) as T;
}

export function resetRateLimits() {
  artisan(['cache:clear']);
}

function e164(local: string) {
  return `+63${local.slice(1)}`;
}

// A finished tier-1 profile that has accepted the Terms and Privacy notice, so a sign-in lands on Browse.
// The user factory would make a new barangay named like a seeded one, so the user gets the first seeded barangay.
export function createCompleteUser(local: string) {
  tinker(
    `$u = App\\Models\\User::factory()->tier1()->create(['phone' => '${e164(local)}', 'barangay_id' => App\\Models\\Barangay::query()->orderBy('id')->value('id'), 'bio' => 'Helps with errands.', 'photo_path' => 'users/e2e.jpg', 'language' => 'en']); app(App\\Services\\ConsentService::class)->acceptTerms($u, config('bayanihan.legal.terms_version'), config('bayanihan.legal.privacy_version'), null, null);`,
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

export function e164Of(local: string) {
  return e164(local);
}

// A staff member with confirmed two-factor, as the admin services require.
const staff =
  "($staff = App\\Models\\AdminUser::query()->where('email', 'e2e-staff@example.test')->first() ?? App\\Models\\AdminUser::factory()->create(['role' => 'owner', 'email' => 'e2e-staff@example.test']))";

export function suspendUser(local: string, reason: string) {
  tinker(
    `${staff}; app(App\\Services\\Admin\\UserAdminService::class)->suspend($staff, App\\Models\\User::query()->where('phone', '${e164(local)}')->firstOrFail(), ${JSON.stringify(reason)});`,
  );
}

const latestCheck = (local: string) =>
  `App\\Models\\Verification::query()->whereHas('user', fn ($q) => $q->where('phone', '${e164(local)}'))->latest('id')->firstOrFail()`;

export function rejectLatestCheck(local: string, reason: string) {
  tinker(
    `${staff}; app(App\\Services\\VerificationService::class)->reject(${latestCheck(local)}, $staff, App\\Enums\\VerificationRejectReason::from('${reason}'));`,
  );
}

export function approveLatestCheck(local: string) {
  tinker(
    `${staff}; app(App\\Services\\VerificationService::class)->approve(${latestCheck(local)}, $staff, 'Lea Mendoza', '1990-04-12');`,
  );
}

// No service sets these stamps on demand (they come from the 90-day jobs), so these are plain model updates.
export function stampReverify(local: string) {
  tinker(
    `App\\Models\\User::query()->where('phone', '${e164(local)}')->firstOrFail()->forceFill(['reverify_required_at' => now()])->save();`,
  );
}

export function stampDormantReview(local: string) {
  tinker(
    `App\\Models\\User::query()->where('phone', '${e164(local)}')->firstOrFail()->forceFill(['dormant_review_required_at' => now()])->save();`,
  );
}
