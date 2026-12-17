import { e164Of, tinker, tinkerJson } from './artisan';
import { apiEnv } from './env';
import { seedOpenTask } from './tasks';
import { pick, seedApplication, startTask, submitProof } from './work';

type Env = Record<string, string>;

const user = (local: string) =>
  `App\\Models\\User::query()->where('phone', '${e164Of(local)}')->firstOrFail()`;

const php = (value: unknown) =>
  `json_decode(base64_decode('${Buffer.from(JSON.stringify(value)).toString('base64')}'), true)`;

const task = (ulid: string) =>
  `App\\Models\\Task::withTrashed()->where('ulid', ${php(ulid)})->firstOrFail()`;

const latestDispute = (taskUlid: string) =>
  `App\\Models\\Dispute::query()->where('task_id', ${task(taskUlid)}->id)->orderByDesc('id')->firstOrFail()`;

const staff =
  "($staff = App\\Models\\AdminUser::query()->where('email', 'e2e-staff@example.test')->first() ?? App\\Models\\AdminUser::factory()->create(['role' => 'owner', 'email' => 'e2e-staff@example.test']))";

const photo = (name: string) =>
  `Illuminate\\Http\\UploadedFile::fake()->image('${name}', 800, 600)`;

export function rate(
  taskUlid: string,
  fromLocal: string,
  stars: number,
  comment: string | null = null,
  env: Env = apiEnv,
) {
  return tinkerJson<string>(
    `$result = app(App\\Services\\RatingService::class)->rate(${user(fromLocal)}, ${task(taskUlid)}, ${stars}, ${php(comment)})->ulid;`,
    env,
  );
}

export function ratingsFor(taskUlid: string, env: Env = apiEnv) {
  return tinkerJson<{ from: string; stars: number; visible: boolean }[]>(
    `$t = ${task(taskUlid)}; $result = App\\Models\\Rating::query()->where('task_id', $t->id)->orderBy('id')->get()->map(fn ($r) => ['from' => $r->from_user_id === $t->poster_id ? 'poster' : 'worker', 'stars' => (int) $r->stars, 'visible' => (bool) $r->visible])->values();`,
    env,
  );
}

// completed_at drives both the 14-day window and the 7-day reveal; the clock can't move in the API's process.
export function backdateCompletion(taskUlid: string, days: number, env: Env = apiEnv) {
  tinker(`${task(taskUlid)}->forceFill(['completed_at' => now()->subDays(${days})])->save();`, env);
}

export function openDispute(
  taskUlid: string,
  posterLocal: string,
  reason = 'not_done',
  statement = 'Hindi natapos ang bakuran, kalahati lang ang nalinis.',
  photos = 0,
  env: Env = apiEnv,
) {
  const files = Array.from({ length: photos }, (_, i) => photo(`p${i}.jpg`)).join(', ');
  return tinkerJson<string>(
    `$result = app(App\\Services\\DisputeService::class)->open(${user(posterLocal)}, ${task(taskUlid)}, App\\Enums\\DisputeReason::from(${php(reason)}), ${php(statement)}, [${files}])->ulid;`,
    env,
  );
}

export function respondDispute(
  taskUlid: string,
  workerLocal: string,
  statement = 'Natapos ko po lahat; may litrato ako ng bakuran pagkatapos.',
  photos = 0,
  env: Env = apiEnv,
) {
  const files = Array.from({ length: photos }, (_, i) => photo(`w${i}.jpg`)).join(', ');
  tinker(
    `app(App\\Services\\DisputeService::class)->addStatement(${user(workerLocal)}, ${latestDispute(taskUlid)}, ${php(statement)}, [${files}]);`,
    env,
  );
}

export function resolveDispute(
  taskUlid: string,
  outcome: 'release_worker' | 'refund_poster' | 'split',
  workerShare: number | null = null,
  note = 'Both sides were heard; this is our decision.',
  env: Env = apiEnv,
) {
  tinker(
    `${staff}; app(App\\Services\\DisputeService::class)->resolve($staff, ${latestDispute(taskUlid)}, App\\Enums\\DisputeOutcome::from(${php(outcome)}), ${workerShare ?? 'null'}, ${php(note)});`,
    env,
  );
}

export function disputesFor(taskUlid: string, env: Env = apiEnv) {
  return tinkerJson<{ ulid: string; status: string; evidence: number }[]>(
    `$result = App\\Models\\Dispute::query()->where('task_id', ${task(taskUlid)}->id)->orderBy('id')->get()->map(fn ($d) => ['ulid' => $d->ulid, 'status' => $d->status->value, 'evidence' => $d->evidence()->count()])->values();`,
    env,
  );
}

export function disputePhotoSizes(taskUlid: string, env: Env = apiEnv) {
  return tinkerJson<number[]>(
    `$d = ${latestDispute(taskUlid)}; $result = $d->evidence()->orderBy('id')->get()->map(fn ($e) => Illuminate\\Support\\Facades\\Storage::disk(App\\Services\\TaskService::WORK_DISK)->size($e->path))->values();`,
    env,
  );
}

// Moves the release time into the past, as the clock would, so the dispute window has closed.
export function passAutoRelease(taskUlid: string, env: Env = apiEnv) {
  tinker(`${task(taskUlid)}->forceFill(['auto_release_at' => now()->subMinute()])->save();`, env);
}

export function backdateResponseDue(taskUlid: string, hours: number, env: Env = apiEnv) {
  tinker(
    `${latestDispute(taskUlid)}->forceFill(['response_due_at' => now()->addHours(${hours})])->save();`,
    env,
  );
}

export function reportsBy(local: string, env: Env = apiEnv) {
  return tinkerJson<{ type: string; reason: string }[]>(
    `$result = App\\Models\\Report::query()->where('reporter_id', ${user(local)}->id)->orderBy('id')->get()->map(fn ($r) => ['type' => $r->reportable_type, 'reason' => $r->reason->value])->values();`,
    env,
  );
}

// Ana's task taken by Ben up to his proof, through the same services as the API's own endpoints.
export function seedProofSubmitted(
  posterLocal: string,
  workerLocal: string,
  task: { title?: string; points?: number } = {},
  env: Env = apiEnv,
) {
  const ulid = seedOpenTask(
    posterLocal,
    {
      title: task.title ?? 'Linis ng bakuran sa Calindagan',
      points: task.points ?? 400,
      at: 'calindagan',
    },
    env,
  );
  pick(seedApplication(ulid, workerLocal, { near: 'calindagan' }, env), env);
  startTask(ulid, workerLocal, 'calindagan', env);
  submitProof(ulid, workerLocal, env);
  return ulid;
}
