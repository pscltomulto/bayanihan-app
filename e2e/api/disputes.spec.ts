import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { fundWallet } from '../support/api/tasks';
import {
  disputesFor,
  openDispute,
  resolveDispute,
  respondDispute,
  seedProofSubmitted,
} from '../support/api/trust';
import { cameraJpeg, pageAs } from '../support/api/ui';
import { taskState } from '../support/api/work';

// Disputes from both sides against the real API, through each outcome (block 48).
test.describe.configure({ mode: 'serial' });

const ana = phone(48, 0);
const ben = phone(48, 1);

test.beforeAll(() => {
  for (const local of [ana, ben]) createCompleteUser(local);
  fundWallet(ana, 6000);
});

test.beforeEach(() => resetRateLimits());

test('release: Ben gives his side through the UI, the decision refreshes Ana’s open page live, both read it', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const task = seedProofSubmitted(ana, ben, { title: 'Dp linis ng gutter sa Piapi' });
  openDispute(task, ana);
  const { ulid } = disputesFor(task)[0]!;

  const worker = await pageAs(browser, ben);
  await worker.page.goto(`/tasks/${task}`);
  await expect(worker.page.getByRole('region', { name: /^\S+ reported a problem$/ })).toContainText(
    /Your side is due /,
  );
  await worker.page.getByRole('link', { name: 'Give your side' }).click();
  await expect(worker.page.getByRole('region', { name: /’s side$/ })).toContainText(
    'Hindi natapos ang bakuran',
  );
  await worker.page
    .getByRole('textbox', { name: 'Your side' })
    .fill('Natapos ko po lahat; may litrato ako ng bakuran pagkatapos.');
  await worker.page.getByRole('button', { name: 'Send your side' }).click();
  await expect(worker.page).toHaveURL(new RegExp(`/disputes/${ulid}$`));
  await expect(worker.page.getByRole('region', { name: /\(you\)$/ })).toContainText(
    'Natapos ko po lahat',
  );
  expect(disputesFor(task)[0]!.status).toBe('open');

  const again = await worker.session.api.post(`disputes/${ulid}/statement`, {
    headers: { 'X-CSRF-TOKEN': worker.session.csrf },
    multipart: { statement: 'Isa pa pong paliwanag dito.' },
  });
  expect(again.status()).toBe(409);
  expect(((await again.json()) as { code: string }).code).toBe('STATEMENT_ALREADY_GIVEN');

  const poster = await pageAs(browser, ana);
  await poster.page.goto(`/tasks/${task}`);
  await expect(poster.page.getByRole('region', { name: 'You reported a problem' })).toContainText(
    /gave their side\. Our team decides by /,
  );
  resolveDispute(task, 'release_worker');
  await expect(
    poster.page.getByRole('region', { name: 'Our team released the points' }),
  ).toContainText(/received 380 pts after the fee\./, { timeout: 20_000 });
  expect(taskState(task).status).toBe('completed');

  await poster.page.goto(`/disputes/${ulid}`);
  await expect(poster.page.getByRole('region', { name: /^Points released to / })).toContainText(
    /receives380 pts · ₱380/,
  );
  await worker.page.reload();
  await expect(worker.page.getByRole('region', { name: 'Points released to you' })).toContainText(
    'You receive380 pts · ₱380',
  );

  const late = await worker.session.api.post(`disputes/${ulid}/evidence`, {
    headers: { 'X-CSRF-TOKEN': worker.session.csrf },
    multipart: {
      'photos[]': {
        name: 'late.jpg',
        mimeType: 'image/jpeg',
        buffer: await cameraJpeg(worker.page, 31),
      },
    },
  });
  expect(late.status()).toBe(409);
  expect(((await late.json()) as { code: string }).code).toBe('DISPUTE_RESOLVED');
});

test('refund: both sides read the refund; the poster’s task page says so, with no rating card', async ({
  browser,
}) => {
  const task = seedProofSubmitted(ana, ben, { title: 'Dp pintura ng gate', points: 300 });
  openDispute(task, ana);
  respondDispute(task, ben);
  resolveDispute(task, 'refund_poster');
  const { ulid } = disputesFor(task)[0]!;

  const poster = await pageAs(browser, ana);
  await poster.page.goto(`/tasks/${task}`);
  await expect(
    poster.page.getByRole('region', { name: 'Our team refunded the points' }),
  ).toContainText('All 300 pts are back in your wallet.');
  await expect(poster.page.getByRole('region', { name: /^How was working with / })).toHaveCount(0);
  await poster.page.getByRole('link', { name: 'See the decision' }).click();
  await expect(poster.page.getByRole('region', { name: 'Points returned to you' })).toContainText(
    'Back to you300 pts · ₱300',
  );

  const worker = await pageAs(browser, ben);
  await worker.page.goto(`/disputes/${ulid}`);
  await expect(worker.page.getByRole('region', { name: /^Points returned to / })).toContainText(
    'The task is cancelled, so there are no ratings.',
  );
});

test('split: photos up to the cap, then the real 422; both sides read the split', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const task = seedProofSubmitted(ana, ben, { title: 'Dp ayos ng bubong', points: 400 });
  openDispute(task, ana, 'poor_quality', 'Malinis ang bubong pero barado pa ang downspout.', 3);
  const { ulid } = disputesFor(task)[0]!;

  const poster = await pageAs(browser, ana);
  await poster.page.goto(`/disputes/${ulid}`);
  const add = poster.page.getByText('Add photos · 1 left');
  await expect(add).toBeVisible();
  await poster.page
    .getByText('Add photos · 1 left')
    .locator('input')
    .setInputFiles({
      name: 'fourth.jpg',
      mimeType: 'image/jpeg',
      buffer: await cameraJpeg(poster.page, 41),
    });
  await expect(
    poster.page.getByText('You’ve added 4 photos, the most for each side.'),
  ).toBeVisible();
  const over = await poster.session.api.post(`disputes/${ulid}/evidence`, {
    headers: { 'X-CSRF-TOKEN': poster.session.csrf },
    multipart: {
      'photos[]': {
        name: 'fifth.jpg',
        mimeType: 'image/jpeg',
        buffer: await cameraJpeg(poster.page, 42),
      },
    },
  });
  expect(over.status()).toBe(422);
  expect(disputesFor(task)[0]!.evidence).toBe(4);

  respondDispute(task, ben);
  resolveDispute(task, 'split', 250);
  await poster.page.reload();
  const split = poster.page.getByRole('region', { name: 'Points split' });
  await expect(split).toContainText('Back to you150 pts');
  await expect(split).toContainText(/’s share250 pts/);

  const worker = await pageAs(browser, ben);
  await worker.page.goto(`/tasks/${task}`);
  await expect(
    worker.page.getByRole('region', { name: 'Our team split the points' }),
  ).toContainText('Your share is 250 pts before the fee');
  await worker.page.getByRole('link', { name: 'See the decision' }).click();
  await expect(worker.page.getByRole('region', { name: 'Points split' })).toContainText(
    'Your share250 pts',
  );
});
