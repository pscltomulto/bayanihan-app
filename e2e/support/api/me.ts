import { e164Of, tinker, tinkerJson } from './artisan';
import { apiEnv } from './env';

type Env = Record<string, string>;

const user = (local: string) =>
  `App\\Models\\User::query()->where('phone', '${e164Of(local)}')->firstOrFail()`;

const php = (value: unknown) =>
  `json_decode(base64_decode('${Buffer.from(JSON.stringify(value)).toString('base64')}'), true)`;

const staff =
  "($staff = App\\Models\\AdminUser::query()->where('email', 'e2e-staff@example.test')->first() ?? App\\Models\\AdminUser::factory()->create(['role' => 'owner', 'email' => 'e2e-staff@example.test']))";

export type ConsentRow = { kind: string; version: string };

export function consentsFor(local: string, env: Env = apiEnv) {
  return tinkerJson<ConsentRow[]>(
    `$result = App\\Models\\Consent::query()->where('user_id', ${user(local)}->id)->orderBy('id')->get()->map(fn ($c) => ['kind' => $c->kind instanceof BackedEnum ? $c->kind->value : (string) $c->kind, 'version' => (string) $c->version])->all();`,
    env,
  );
}

export function currentLegalVersions(env: Env = apiEnv) {
  return tinkerJson<{ terms: string; privacy: string; id: string }>(
    `$result = ['terms' => config('bayanihan.legal.terms_version'), 'privacy' => config('bayanihan.legal.privacy_version'), 'id' => config('bayanihan.legal.id_consent_version')];`,
    env,
  );
}

export function languageOf(local: string, env: Env = apiEnv) {
  return tinkerJson<string>(
    `$l = ${user(local)}->language; $result = $l instanceof BackedEnum ? $l->value : (string) $l;`,
    env,
  );
}

export type NoticeRow = { id: string; kind: string; read: boolean };

export function notificationsFor(local: string, kind?: string, env: Env = apiEnv) {
  const only = kind ? `->filter(fn ($n) => ($n->data['kind'] ?? null) === ${php(kind)})` : '';
  return tinkerJson<NoticeRow[]>(
    `$result = ${user(local)}->notifications()->orderByDesc('created_at')->get()${only}->map(fn ($n) => ['id' => $n->id, 'kind' => $n->data['kind'] ?? $n->type, 'read' => $n->read_at !== null])->values()->all();`,
    env,
  );
}

// Through StandingService::penalise (inside a transaction, as its callers run it), so the notice is the API's own.
export function lowerStanding(
  local: string,
  reason: 'worker_dropout' | 'poster_cancelled',
  env: Env = apiEnv,
) {
  return tinkerJson<number>(
    `$id = ${user(local)}->id; $result = DB::transaction(fn () => app(App\\Services\\StandingService::class)->penalise($id, App\\Enums\\StandingReason::from(${php(reason)})));`,
    env,
  );
}

export function standingOf(local: string, env: Env = apiEnv) {
  return tinkerJson<number>(
    `$result = (int) DB::table('user_stats')->where('user_id', ${user(local)}->id)->value('standing');`,
    env,
  );
}

export function suspend(local: string, reason: string, env: Env = apiEnv) {
  tinker(
    `${staff}; app(App\\Services\\Admin\\UserAdminService::class)->suspend($staff, ${user(local)}, ${php(reason)});`,
    env,
  );
}

export function unsuspend(local: string, env: Env = apiEnv) {
  tinker(
    `${staff}; app(App\\Services\\Admin\\UserAdminService::class)->reinstate($staff, ${user(local)}, 'E2E: reinstated.');`,
    env,
  );
}

export function warnUser(local: string, message: string, env: Env = apiEnv) {
  tinker(
    `${staff}; app(App\\Services\\Admin\\UserAdminService::class)->warn($staff, ${user(local)}, ${php(message)});`,
    env,
  );
}

// ID check sent and approved through VerificationService, so the account is tier 2 with its id_images row and ID consent.
export function seedTier2WithIdConsent(local: string, env: Env = apiEnv) {
  const image = (name: string) =>
    `Illuminate\\Http\\UploadedFile::fake()->image('${name}', 1200, 900)`;
  tinker(
    `${staff}; $u = ${user(local)}; $v = app(App\\Services\\VerificationService::class)->submit($u, App\\Enums\\IdType::from('philsys'), ${image('id.jpg')}, ${image('selfie.jpg')}, config('bayanihan.legal.id_consent_version'), null, null); app(App\\Services\\VerificationService::class)->approve($v, $staff, 'Ben Santos', '1990-04-12');`,
    env,
  );
}

// The id_images consent row, tied to the verification it was given for.
export function idConsentsFor(local: string, env: Env = apiEnv) {
  return tinkerJson<{ version: string; verification: boolean }[]>(
    `$result = App\\Models\\Consent::query()->where('user_id', ${user(local)}->id)->where('kind', 'id_images')->get()->map(fn ($c) => ['version' => $c->version, 'verification' => $c->verification_id !== null])->all();`,
    env,
  );
}

export function tierOf(local: string, env: Env = apiEnv) {
  return tinkerJson<number>(
    `$t = ${user(local)}->tier; $result = $t instanceof BackedEnum ? $t->value : (int) $t;`,
    env,
  );
}

export type ProfileRow = {
  display_name: string | null;
  bio: string | null;
  barangay: string | null;
  skills: string[];
  photo: boolean;
};

export function profileOf(local: string, env: Env = apiEnv) {
  return tinkerJson<ProfileRow>(
    `$u = ${user(local)}; $result = ['display_name' => $u->display_name, 'bio' => $u->bio, 'barangay' => $u->barangay?->key, 'skills' => $u->skills()->orderBy('key')->pluck('key')->all(), 'photo' => filled($u->photo_path)];`,
    env,
  );
}
