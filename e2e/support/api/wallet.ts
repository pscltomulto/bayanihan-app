import { e164Of, tinker, tinkerJson } from './artisan';
import { apiEnv } from './env';

type Env = Record<string, string>;

const user = (local: string) =>
  `App\\Models\\User::query()->where('phone', '${e164Of(local)}')->firstOrFail()`;

const php = (value: unknown) =>
  `json_decode(base64_decode('${Buffer.from(JSON.stringify(value)).toString('base64')}'), true)`;

const staff =
  "($staff = App\\Models\\AdminUser::query()->where('email', 'e2e-staff@example.test')->first() ?? App\\Models\\AdminUser::factory()->create(['role' => 'owner', 'email' => 'e2e-staff@example.test']))";

// Cash-outs need an ID-verified account (tier 2); the factory state is what the API's own tests use.
export function makeIdVerified(local: string, env: Env = apiEnv) {
  tinker(`${user(local)}->forceFill(['tier' => 2])->save();`, env);
}

// Through PayoutAccountService::add; usableNow moves created_at back past the 24-hour wait, as the clock would.
export function addPayoutAccount(
  local: string,
  number: string,
  options: { channel?: 'gcash' | 'maya'; usableNow?: boolean } = {},
  env: Env = apiEnv,
) {
  const back = options.usableNow ? "->forceFill(['created_at' => now()->subHours(25)])" : '';
  return tinkerJson<string>(
    `$a = app(App\\Services\\PayoutAccountService::class)->add(${user(local)}, App\\Enums\\PayoutChannel::from(${php(options.channel ?? 'gcash')}), ${php(number)}); $a${back}->save(); $result = $a->ulid;`,
    env,
  );
}

export type CashOutRow = {
  ulid: string;
  status: string;
  points: number;
  fee: number;
  net_amount: number;
  request_key: string;
};

export function cashOutsFor(local: string, env: Env = apiEnv) {
  return tinkerJson<CashOutRow[]>(
    `$result = App\\Models\\CashOut::query()->where('user_id', ${user(local)}->id)->orderBy('id')->get()->map(fn ($c) => ['ulid' => $c->ulid, 'status' => $c->status->value, 'points' => (int) $c->points, 'fee' => (int) $c->fee, 'net_amount' => (int) $c->net_amount, 'request_key' => $c->request_key])->values();`,
    env,
  );
}

export function cashOutCountByKey(key: string, env: Env = apiEnv) {
  return tinkerJson<number>(
    `$result = App\\Models\\CashOut::query()->where('request_key', ${php(key)})->count();`,
    env,
  );
}

export function cashInCountByKey(key: string, env: Env = apiEnv) {
  return tinkerJson<number>(
    `$result = App\\Models\\CashIn::query()->where('request_key', ${php(key)})->count();`,
    env,
  );
}

export function cashInsFor(local: string, env: Env = apiEnv) {
  return tinkerJson<{ ulid: string; status: string; points: number; request_key: string }[]>(
    `$result = App\\Models\\CashIn::query()->where('user_id', ${user(local)}->id)->orderBy('id')->get()->map(fn ($c) => ['ulid' => $c->ulid, 'status' => $c->status->value, 'points' => (int) $c->points, 'request_key' => $c->request_key])->values();`,
    env,
  );
}

export function cashInStatus(ulid: string, env: Env = apiEnv) {
  return tinkerJson<string>(
    `$result = App\\Models\\CashIn::query()->where('ulid', ${php(ulid)})->firstOrFail()->status->value;`,
    env,
  );
}

// The checkout's hour passes (plus the job's grace), then the API's own expiry job runs.
export function expireCashIn(ulid: string, env: Env = apiEnv) {
  tinker(
    `App\\Models\\CashIn::query()->where('ulid', ${php(ulid)})->firstOrFail()->forceFill(['expires_at' => now()->subMinutes(11)])->save(); App\\Jobs\\ExpireCashIns::dispatchSync();`,
    env,
  );
}

export function cashOutStatus(ulid: string, env: Env = apiEnv) {
  return tinkerJson<string>(
    `$result = App\\Models\\CashOut::query()->where('ulid', ${php(ulid)})->firstOrFail()->status->value;`,
    env,
  );
}

export function freezeCashOuts(local: string, env: Env = apiEnv) {
  tinker(
    `${staff}; app(App\\Services\\WalletService::class)->setCashOutFrozen(${user(local)}, true, $staff, 'e2e fraud check');`,
    env,
  );
}

export function walletBuckets(local: string, env: Env = apiEnv) {
  return tinkerJson<{ available: number; locked: number; pending_cash_out: number }>(
    `$w = App\\Models\\Wallet::query()->where('user_id', ${user(local)}->id)->firstOrFail(); $result = ['available' => (int) $w->available, 'locked' => (int) $w->locked, 'pending_cash_out' => (int) $w->pending_cash_out];`,
    env,
  );
}

export type BalancedGroup = { group: string; types: string[]; sum: number; rest: number };

// Every ledger group that touched this user's wallet. `rest` is the group's sum once the boundary legs are taken
// out (cash_in credits, and a paid cash-out's net leaving pending_cash_out), the rule the API's LedgerAuditor checks.
export function ledgerGroupsOf(local: string, env: Env = apiEnv) {
  return tinkerJson<BalancedGroup[]>(
    `$groups = App\\Models\\LedgerEntry::query()->where('wallet_user_id', ${user(local)}->id)->distinct()->pluck('group_ulid'); $result = App\\Models\\LedgerEntry::query()->whereIn('group_ulid', $groups)->orderBy('id')->get()->groupBy('group_ulid')->map(fn ($rows, $group) => ['group' => $group, 'types' => $rows->map(fn ($row) => $row->type->value)->unique()->values(), 'sum' => (int) $rows->sum('amount'), 'rest' => (int) $rows->reject(fn ($row) => $row->type->value === 'cash_in' || ($row->type->value === 'cash_out' && $row->bucket->value === 'pending_cash_out' && $row->amount < 0))->sum('amount')])->values();`,
    env,
  );
}

// The API's own ledger audit over the whole e2e database: every problem it finds, or none.
export function ledgerProblems(env: Env = apiEnv) {
  return tinkerJson<string[]>(`$result = app(App\\Services\\LedgerAuditor::class)->check();`, env);
}

export function payoutAccountsOf(local: string, env: Env = apiEnv) {
  return tinkerJson<{ ulid: string; is_default: boolean; channel: string }[]>(
    `$result = App\\Models\\PayoutAccount::query()->where('user_id', ${user(local)}->id)->orderBy('id')->get()->map(fn ($a) => ['ulid' => $a->ulid, 'is_default' => (bool) $a->is_default, 'channel' => $a->channel->value])->values();`,
    env,
  );
}

// The 24-hour auto-refund of a failed payout, run now with its failure moved past the wait.
export function autoRefundCashOut(ulid: string, env: Env = apiEnv) {
  return tinkerJson<boolean>(
    `$c = App\\Models\\CashOut::query()->where('ulid', ${php(ulid)})->firstOrFail(); $result = app(App\\Services\\CashOutService::class)->refundFailed($c, now()->addMinute());`,
    env,
  );
}

// A cash-out within fraud.fast_cash_out_hours of a paid cash-in is held for review (FraudService), so a seeded
// balance meant to be cashed out is moved back in time, as days of waiting would.
export function ageCashIns(local: string, days = 3, env: Env = apiEnv) {
  tinker(
    `App\\Models\\CashIn::query()->where('user_id', ${user(local)}->id)->update(['paid_at' => now()->subDays(${days}), 'created_at' => now()->subDays(${days})]);`,
    env,
  );
}
