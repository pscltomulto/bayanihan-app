import { e164Of, tinker, tinkerJson } from './artisan';
import { apiEnv } from './env';
import { centers } from './tasks';

type Env = Record<string, string>;

const user = (local: string) =>
  `App\\Models\\User::query()->where('phone', '${e164Of(local)}')->firstOrFail()`;

const php = (value: unknown) =>
  `json_decode(base64_decode('${Buffer.from(JSON.stringify(value)).toString('base64')}'), true)`;

const task = (ulid: string) =>
  `App\\Models\\Task::withTrashed()->where('ulid', ${php(ulid)})->firstOrFail()`;

const application = (ulid: string) =>
  `App\\Models\\Application::query()->where('ulid', ${php(ulid)})->firstOrFail()`;

// A real application through ApplicationService::apply, so limits, counts and the 15th-closes rule apply.
export function seedApplication(
  taskUlid: string,
  workerLocal: string,
  data: { note?: string; hoursFromNow?: number; near?: keyof typeof centers } = {},
  env: Env = apiEnv,
) {
  const at = data.near ? centers[data.near] : null;
  const body = { note: data.note ?? 'Kaya ko po.', ...(at ? { lat: at.lat, lng: at.lng } : {}) };
  return tinkerJson<string>(
    `$data = ${php(body)}; $data['earliest_start_at'] = now()->addHours(${data.hoursFromNow ?? 2})->utc()->format('Y-m-d\\TH:i:sP'); $result = app(App\\Services\\ApplicationService::class)->apply(${user(workerLocal)}, ${task(taskUlid)}, $data, [])->ulid;`,
    env,
  );
}

// The poster's pick, through ApplicationService::accept, as POST /applications/{ulid}/accept does.
export function pick(applicationUlid: string, env: Env = apiEnv) {
  tinker(
    `app(App\\Services\\ApplicationService::class)->accept(${application(applicationUlid)});`,
    env,
  );
}

export function startTask(
  taskUlid: string,
  workerLocal: string,
  near: keyof typeof centers | null = null,
  env: Env = apiEnv,
) {
  const checkin = near ? php(centers[near]) : 'null';
  tinker(
    `app(App\\Services\\TaskService::class)->start(${user(workerLocal)}, ${task(taskUlid)}, ${checkin}, []);`,
    env,
  );
}

export function submitProof(taskUlid: string, workerLocal: string, env: Env = apiEnv) {
  const image = `Illuminate\\Http\\UploadedFile::fake()->image('after.jpg', 800, 600)`;
  tinker(
    `app(App\\Services\\TaskService::class)->submitProof(${user(workerLocal)}, ${task(taskUlid)}, 'Tapos na po.', null, [${image}]);`,
    env,
  );
}

// No service moves hidden_at on demand (it follows completion by 7 days), so this is a plain model update.
export function setHiddenAt(taskUlid: string, when: 'past' | 'future', env: Env = apiEnv) {
  tinker(
    `App\\Models\\TaskLocation::query()->whereKey(${task(taskUlid)}->id)->firstOrFail()->forceFill(['hidden_at' => now()->${when === 'past' ? 'subMinute()' : 'addDays(7)'}])->save();`,
    env,
  );
}

// The API runs in its own process, so time can't be travelled there; moving the pick back in time
// moves no_start_cancel_at with it, which is what the clock would have done.
export function backdatePick(taskUlid: string, hours: number, env: Env = apiEnv) {
  tinker(
    `${task(taskUlid)}->forceFill(['accepted_at' => now()->subHours(${hours})])->save();`,
    env,
  );
}

export function messagesFor(taskUlid: string, env: Env = apiEnv) {
  return tinkerJson<{ from: string; body: string | null; type: string }[]>(
    `$t = ${task(taskUlid)}; $result = App\\Models\\ChatMessage::query()->where('task_id', $t->id)->orderBy('id')->get()->map(fn ($m) => ['from' => $m->sender_id === null ? 'system' : ($m->sender_id === $t->poster_id ? 'poster' : 'worker'), 'body' => $m->body, 'type' => $m->type->value])->values();`,
    env,
  );
}

export function afterPhotoCount(taskUlid: string, env: Env = apiEnv) {
  return tinkerJson<number>(
    `$result = App\\Models\\TaskPhoto::query()->where('task_id', ${task(taskUlid)}->id)->where('kind', App\\Enums\\TaskPhotoKind::Proof)->count();`,
    env,
  );
}

export function taskState(taskUlid: string, env: Env = apiEnv) {
  return tinkerJson<{
    status: string;
    auto_release_at: string | null;
    proof_submitted_at: string | null;
    worker: string | null;
  }>(
    `$t = ${task(taskUlid)}; $result = ['status' => $t->status->value, 'auto_release_at' => $t->auto_release_at?->toIso8601ZuluString(), 'proof_submitted_at' => $t->proof_submitted_at?->toIso8601ZuluString(), 'worker' => $t->worker?->phone];`,
    env,
  );
}

export function walletOf(local: string, env: Env = apiEnv) {
  return tinkerJson<{ available: number; locked: number }>(
    `$w = App\\Models\\Wallet::query()->where('user_id', ${user(local)}->id)->firstOrFail(); $result = ['available' => (int) $w->available, 'locked' => (int) $w->locked];`,
    env,
  );
}

export function applicationStatus(ulid: string, env: Env = apiEnv) {
  return tinkerJson<string>(`$result = ${application(ulid)}->status->value;`, env);
}

// The API's own seeded user, for an account that needs only a phone (Carla is a stranger to the task).
export function userUlid(local: string, env: Env = apiEnv) {
  return tinkerJson<string>(`$result = ${user(local)}->ulid;`, env);
}

export function withdrawApplication(
  applicationUlid: string,
  workerLocal: string,
  env: Env = apiEnv,
) {
  tinker(
    `app(App\\Services\\ApplicationService::class)->withdraw(${user(workerLocal)}, ${application(applicationUlid)});`,
    env,
  );
}

export function confirmTask(taskUlid: string, posterLocal: string, env: Env = apiEnv) {
  tinker(
    `app(App\\Services\\TaskService::class)->confirm(${user(posterLocal)}, ${task(taskUlid)});`,
    env,
  );
}

export function closeApplications(taskUlid: string, env: Env = apiEnv) {
  tinker(
    `app(App\\Services\\ApplicationService::class)->closeApplications(${task(taskUlid)});`,
    env,
  );
}

export function releaseWorker(taskUlid: string, workerLocal: string, env: Env = apiEnv) {
  tinker(
    `app(App\\Services\\TaskService::class)->releaseWorker(${user(workerLocal)}, ${task(taskUlid)}, null);`,
    env,
  );
}

// Moves the deadline as the clock would, for a form left open past it.
export function setDeadline(taskUlid: string, iso: string, env: Env = apiEnv) {
  tinker(`${task(taskUlid)}->forceFill(['deadline_at' => ${php(iso)}])->save();`, env);
}

export function applicationPhotoSizes(applicationUlid: string, env: Env = apiEnv) {
  return tinkerJson<number[]>(
    `$disk = Illuminate\\Support\\Facades\\Storage::disk(App\\Services\\ApplicationService::PHOTO_DISK); $result = ${application(applicationUlid)}->photos()->orderBy('sort')->get()->map(fn ($p) => $disk->size($p->path))->values();`,
    env,
  );
}

export function applicationOf(taskUlid: string, workerLocal: string, env: Env = apiEnv) {
  return tinkerJson<string | null>(
    `$result = App\\Models\\Application::query()->where('task_id', ${task(taskUlid)}->id)->where('worker_id', ${user(workerLocal)}->id)->value('ulid');`,
    env,
  );
}

export function setTier(local: string, tier: 0 | 1 | 2, env: Env = apiEnv) {
  tinker(`${user(local)}->forceFill(['tier' => ${tier}])->save();`, env);
}
