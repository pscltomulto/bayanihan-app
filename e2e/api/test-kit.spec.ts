import { expect, test } from '@playwright/test';
import { createCompleteUser } from '../support/api/artisan';
import { apiEnv } from '../support/api/env';
import { phone } from '../support/api/phones';
import {
  addModerationWord,
  cancelTask,
  fundWallet,
  ledgerForTask,
  seedOpenTask,
  taskCountByKey,
} from '../support/api/tasks';

const elsewhere = { ...apiEnv, DB_DATABASE: 'bayanihan' };

test('the I5 fixture helpers refuse a database that is not an _e2e one', () => {
  const local = phone(10, 0);
  expect(() => fundWallet(local, 100, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => seedOpenTask(local, {}, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => ledgerForTask('01JBF6Q2M8R4T6V8X0Z2B4D6F8', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => taskCountByKey('key', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => addModerationWord('word', 'block', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => cancelTask('01JBF6Q2M8R4T6V8X0Z2B4D6F8', elsewhere)).toThrow(/must end in _e2e/);
});

test('a funded poster seeds a real task whose escrow group sums to zero, and a cancel refunds it', () => {
  const local = phone(10, 1);
  createCompleteUser(local);
  fundWallet(local, 500);
  const ulid = seedOpenTask(local, { points: 300, at: 'piapi' });
  expect(ulid).toMatch(/^[0-9a-z]{26}$/i);

  const [lock] = ledgerForTask(ulid);
  expect(lock).toMatchObject({ types: ['escrow_lock'], sum: 0 });
  expect(lock!.rows).toEqual([
    { type: 'escrow_lock', bucket: 'available', amount: -300 },
    { type: 'escrow_lock', bucket: 'locked', amount: 300 },
  ]);

  cancelTask(ulid);
  const groups = ledgerForTask(ulid);
  expect(groups).toHaveLength(2);
  for (const group of groups) expect(group.sum).toBe(0);
});
