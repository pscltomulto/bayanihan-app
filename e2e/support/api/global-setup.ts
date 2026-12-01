import { artisan, resetRateLimits, tinker } from './artisan';
import { assertSafeTarget } from './env';

export default function globalSetup() {
  assertSafeTarget();
  artisan(['migrate:fresh', '--seed', '--force']);
  resetRateLimits();
  tinker("Illuminate\\Support\\Facades\\Redis::connection('default')->flushdb();");
}
