import { e164Of, tinker, tinkerJson } from './artisan';
import { apiEnv } from './env';

type Env = Record<string, string>;

const user = (local: string) =>
  `App\\Models\\User::query()->where('phone', '${e164Of(local)}')->firstOrFail()`;

// Values travel as base64 JSON, so no title or word can break out of the PHP string.
const php = (value: unknown) =>
  `json_decode(base64_decode('${Buffer.from(JSON.stringify(value)).toString('base64')}'), true)`;

// The centers the API's BarangaySeeder gives these barangays (a placeholder grid around the city center).
export const centers = {
  bantayan: { lat: 9.3248, lng: 123.2814 },
  calindagan: { lat: 9.3008, lng: 123.2934 },
  daro: { lat: 9.2768, lng: 123.3054 },
  piapi: { lat: 9.3368, lng: 123.3054 },
} as const;

// A paid cash-in credited through WalletService::creditCashIn, as the API's own test fixtures fund wallets.
// (An adjustment would draw on the platform wallet, which is empty in a fresh database.)
export function fundWallet(local: string, points: number, env: Env = apiEnv) {
  if (!Number.isInteger(points) || points <= 0) throw new Error(`Cannot fund ${points} points`);
  tinker(
    `$cashIn = App\\Models\\CashIn::factory()->create(['user_id' => ${user(local)}->id, 'points' => ${points}, 'amount_charged_centavos' => ${points * 100}, 'status' => App\\Enums\\CashInStatus::Paid, 'paid_at' => now()]); app(App\\Services\\WalletService::class)->creditCashIn($cashIn);`,
    env,
  );
}

export type SeedTask = {
  title?: string;
  description?: string;
  category?: string;
  points?: number;
  at?: keyof typeof centers;
  hoursAhead?: number;
  landmark?: string;
};

// Posts through TaskService::create, so the escrow is locked as for a real post. The poster needs the points.
export function seedOpenTask(local: string, task: SeedTask = {}, env: Env = apiEnv) {
  const at = centers[task.at ?? 'daro'];
  const data = {
    title: task.title ?? 'Fix a leaking kitchen faucet',
    description:
      task.description ??
      'The faucet under the kitchen sink drips all day. Bring your own tools if you can.',
    category: task.category ?? 'plumbing',
    points: task.points ?? 300,
    lat: at.lat,
    lng: at.lng,
    location_source: 'gps',
    landmark: task.landmark ?? null,
    proof_photos_required: true,
  };
  const hours = task.hoursAhead ?? 24;
  return tinkerJson<string>(
    `$data = ${php(data)}; $data['deadline_at'] = now()->addHours(${hours})->utc()->format('Y-m-d\\TH:i:s\\Z'); $result = app(App\\Services\\TaskService::class)->create(${user(local)}, $data, 'e2e-seed-'.Illuminate\\Support\\Str::ulid())[0]->ulid;`,
    env,
  );
}

export type LedgerGroup = {
  group: string;
  types: string[];
  rows: { type: string; bucket: string; amount: number }[];
  sum: number;
};

export function ledgerForTask(ulid: string, env: Env = apiEnv) {
  return tinkerJson<LedgerGroup[]>(
    `$task = App\\Models\\Task::withTrashed()->where('ulid', ${php(ulid)})->firstOrFail(); $result = App\\Models\\LedgerEntry::query()->where('task_id', $task->id)->orderBy('id')->get()->groupBy('group_ulid')->map(fn ($rows, $group) => ['group' => $group, 'types' => $rows->map(fn ($row) => $row->type->value)->unique()->values(), 'rows' => $rows->map(fn ($row) => ['type' => $row->type->value, 'bucket' => $row->bucket->value, 'amount' => (int) $row->amount])->values(), 'sum' => (int) $rows->sum('amount')])->values();`,
    env,
  );
}

export function taskCountByKey(key: string, env: Env = apiEnv) {
  return tinkerJson<number>(
    `$result = App\\Models\\Task::withTrashed()->where('create_key', ${php(key)})->count();`,
    env,
  );
}

export function addModerationWord(word: string, action: 'block' | 'review', env: Env = apiEnv) {
  tinker(
    `App\\Models\\ModerationWord::query()->create(['word' => ${php(word)}, 'language' => 'en', 'action' => ${php(action)}]);`,
    env,
  );
}

// The poster's cancel, through TaskService::cancel, so the refund is ledgered as for a real one.
export function cancelTask(ulid: string, env: Env = apiEnv) {
  tinker(
    `app(App\\Services\\TaskService::class)->cancel(App\\Models\\Task::query()->where('ulid', ${php(ulid)})->firstOrFail());`,
    env,
  );
}
