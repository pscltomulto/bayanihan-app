import { ana, ben, categories } from './fixtures/tasks';
import { FakeReverb } from './support/fake-reverb';
import { api, axe, cors, frames, noSideScroll } from './support/screens';
import { expect, test, type Page } from './support/test';

// Every I7 screen at 360, 768 and 1280 px in light and dark: axe, no side scroll and a review shot.
const taskUlid = '01JC4TASK0CA1NDAGAN0000T01';
const disputeUlid = '01JC4D1SPVTE00000000000D01';
const cashOutUlid = '01JC4CASH0VT000000000000C1';
const accountUlid = '01JC4PAY0GCASH00000000P001';
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const jpeg = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);

const longTitle = 'Paglinis ng buong bakuran at pagtapon ng dahon sa Piapi, Lun';

const base = {
  ulid: taskUlid,
  title: 'Linis ng bakuran sa Calindagan',
  description: 'Walisin at ipunin ang mga tuyong dahon sa bakuran, mga 40 square meters.',
  category: categories[0],
  points: 400,
  fee: 20,
  worker_receives: 380,
  barangay: { key: 'calindagan', name: 'Calindagan' },
  approx_location: { lat: 9.3008, lng: 123.2934, radius_m: 350 },
  distance_km: null,
  deadline_at: inDays(2),
  applicant_count: 2,
  applications_open: false,
  photos: [],
  poster: ana,
  my_application: null,
  proof_photos_required: true,
  started_at: ago(300),
  proof_submitted_at: ago(60),
  auto_release_at: new Date(Date.now() + 23 * 3_600_000).toISOString(),
  completed_at: null,
  completed_by: null,
  worker: ben,
  work: {
    note: 'Tapos na po. Nasa sako sa likod ang mga dahon.',
    before_photos: [],
    after_photos: [],
  },
  chat_channel: `task.${taskUlid}.${ben.ulid}`,
  cancel_request: null,
  dispute: null,
  rating: null,
  created_at: ago(900),
  location: {
    lat: 9.30187,
    lng: 123.29461,
    landmark: 'Tapat ng sari-sari store, asul na gate',
    address_text: 'Purok 3, Calindagan',
  },
};
const posterExtra = {
  my_role: 'poster',
  moderation: 'clean',
  applications_closed_reason: 'accepted',
  reopen_count: 0,
  checkin: { start_distance_m: 40, proof_distance_m: 35, flagged: false },
  no_start_cancel_at: null,
  cancel_reason: null,
  cancelled_at: null,
};
const disputeBlock = {
  ulid: disputeUlid,
  status: 'awaiting_response',
  reason: 'not_done',
  opened_by: 'poster',
  response_due_at: new Date(Date.now() + 20 * 3_600_000).toISOString(),
  decision_due_at: inDays(3),
};

const tasks = {
  open: {
    ...base,
    status: 'open',
    my_role: null,
    applications_open: true,
    worker: null,
    work: null,
    chat_channel: null,
    location: undefined,
  },
  posterProof: { ...base, ...posterExtra, status: 'proof_submitted' },
  posterPaid: {
    ...base,
    ...posterExtra,
    status: 'completed',
    auto_release_at: null,
    completed_at: ago(30),
    completed_by: 'poster',
    rating: { mine: null, theirs: null, can_rate: true, rate_until: inDays(14) },
  },
  workerDisputed: {
    ...base,
    title: longTitle,
    status: 'disputed',
    my_role: 'worker',
    auto_release_at: null,
    dispute: disputeBlock,
  },
};

const evidence = (n: number) => ({
  ulid: `01JC4EV1DENCEP0000000E00${n}`,
  url: `${api}/disputes/${disputeUlid}/evidence/P${n}?signature=x`,
  created_at: ago(40),
});
const disputeOpen = {
  ulid: disputeUlid,
  task_ulid: taskUlid,
  reason: 'not_done',
  status: 'open',
  opened_by: 'poster',
  statements: {
    poster: 'Kalahati lang ng bakuran ang nalinis. Naiwan pa ang mga dahon sa likod.',
    worker: 'Nalinis ko po ang buong bakuran, may litrato ako ng likod.',
  },
  evidence: { poster: [evidence(1), evidence(2)], worker: [] },
  response_due_at: disputeBlock.response_due_at,
  decision_due_at: disputeBlock.decision_due_at,
  outcome: null,
  worker_share: null,
  admin_note: null,
  resolved_at: null,
  created_at: ago(40),
};
const disputeSplit = {
  ...disputeOpen,
  status: 'resolved',
  outcome: 'split',
  worker_share: 250,
  admin_note: 'Both sides were heard. Half the yard was left, so the points are split.',
  resolved_at: ago(5),
};

const wallet = {
  available: 380,
  locked: 400,
  pending_cash_out: 0,
  payments_live: true,
  cash_in: { allowed: true, blocked_reason: null, min: 50, max: 10000, left_today: 18750 },
  cash_out: { allowed: true, blocked_reason: null, min: 100, max: 10000, fee: 15, left_today: 1 },
};
const row = (n: number, kind: string, amount: number, buckets: object, extra: object) => ({
  group_ulid: `01JC4GR0VP0000000000000G0${n}`,
  kind,
  amount,
  buckets,
  task: null,
  cash_in: null,
  cash_out: null,
  created_at: ago(n * 600),
  ...extra,
});
const history = {
  data: [
    row(
      1,
      'task_paid',
      380,
      { available: 380, locked: 0, pending_cash_out: 0 },
      {
        task: { ulid: taskUlid, title: base.title },
      },
    ),
    // The API allows titles up to 60 characters; a long one must not push the page sideways.
    row(
      5,
      'task_settled',
      0,
      { available: 0, locked: -400, pending_cash_out: 0 },
      {
        task: { ulid: taskUlid, title: longTitle },
      },
    ),
    row(
      2,
      'task_posted',
      -400,
      { available: -400, locked: 400, pending_cash_out: 0 },
      {
        task: { ulid: '01JC4TASK0GATE0000000000T3', title: 'Ayusin ang trangka ng gate' },
      },
    ),
    row(
      3,
      'cash_in',
      500,
      { available: 500, locked: 0, pending_cash_out: 0 },
      {
        cash_in: { ulid: '01JC4CASH1N000000000000C91' },
      },
    ),
    row(
      4,
      'cash_out_paid',
      0,
      { available: 0, locked: 0, pending_cash_out: -500 },
      {
        cash_out: { ulid: cashOutUlid },
      },
    ),
  ],
  meta: { next_cursor: null, per_page: 20 },
};
const account = {
  ulid: accountUlid,
  channel: 'gcash',
  account_number_masked: '•••• 4567',
  is_default: true,
  usable_from: inDays(-20),
  created_at: inDays(-21),
};
const cashOut = {
  ulid: cashOutUlid,
  points: 380,
  fee: 15,
  net_amount: 365,
  channel: 'gcash',
  account_number_masked: '•••• 4567',
  status: 'processing',
  failure_reason: null,
  paid_at: null,
  created_at: ago(3),
};

async function stub(page: Page, task: object, dispute: object = disputeOpen) {
  await page.route(`${api}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const path = pathname.replace('/api/v1', '');
    const json = (body: unknown) => route.fulfill({ json: body, headers: cors });
    if (route.request().method() !== 'GET') return route.fallback();
    if (path === `/tasks/${taskUlid}`) return json({ data: task });
    if (path === `/tasks/${taskUlid}/messages`) {
      return json({
        data: [],
        meta: { next_cursor: null, per_page: 30, unread_count: 0, locked_at: null },
      });
    }
    if (path === `/disputes/${disputeUlid}`) return json({ data: dispute });
    if (path.startsWith(`/disputes/${disputeUlid}/evidence/`)) {
      return route.fulfill({ body: jpeg, contentType: 'image/jpeg', headers: cors });
    }
    if (path === '/wallet') return json({ data: wallet });
    if (path === '/wallet/history') return json(history);
    if (path === '/wallet/payout-accounts') return json({ data: [account] });
    if (path === `/wallet/cash-outs/${cashOutUlid}`) return json({ data: cashOut });
    return route.fallback();
  });
}

// Several screens and axe per test take a while on a busy machine.
test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }) => {
  await new FakeReverb().attach(page.context(), 'me');
  await page
    .context()
    .route('http://localhost:8000/api/broadcasting/auth', (route) =>
      route.fulfill({ json: { auth: 'bayanihan-e2e-key:signature' }, headers: cors }),
    );
});

async function check(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await noSideScroll(page);
  await axe(page);
  await page.screenshot({ path: `test-results/shots/u6u7-${name}.png` });
}

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const name = (screen: string) => `${screen}-${width}-${theme}`;

      test('the rating card and sheet, the problem form and the report sheet pass axe', async ({
        page,
      }) => {
        await stub(page, tasks.posterPaid);
        await page.goto(`/tasks/${taskUlid}`);
        await expect(page.getByRole('region', { name: 'How was working with Ben?' })).toBeVisible();
        await check(page, name('rating-card'));
        await page.getByRole('button', { name: 'Rate Ben' }).click();
        await page
          .getByRole('dialog', { name: 'Rate Ben' })
          .getByRole('radio', { name: '4 of 5: Good' })
          .click();
        await check(page, name('rating-sheet'));

        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await stub(page, tasks.posterProof);
        await page.goto(`/tasks/${taskUlid}/problem`);
        await expect(page.getByRole('button', { name: /^Report and hold 400 pts$/ })).toBeVisible();
        await page
          .getByRole('radio', { name: /Not done/ })
          .first()
          .click();
        await check(page, name('problem-form'));

        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await stub(page, tasks.open);
        await page.goto(`/tasks/${taskUlid}`);
        await page.getByRole('button', { name: 'More: report this task' }).click();
        await page.getByRole('button', { name: 'Report this task' }).click();
        await expect(page.getByRole('dialog', { name: 'Report this task' })).toBeVisible();
        await check(page, name('report-sheet'));
      });

      test('the disputed page, Give your side and the problem review pass axe', async ({
        page,
      }) => {
        await stub(page, tasks.workerDisputed, {
          ...disputeOpen,
          status: 'awaiting_response',
          statements: { ...disputeOpen.statements, worker: null },
        });
        await page.goto(`/tasks/${taskUlid}`);
        await expect(page.getByRole('link', { name: 'Give your side' })).toBeVisible();
        await check(page, name('disputed-worker'));
        await page.getByRole('link', { name: 'Give your side' }).click();
        await expect(page.getByRole('textbox', { name: 'Your side' })).toBeVisible();
        await check(page, name('respond'));

        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await stub(page, tasks.workerDisputed, disputeOpen);
        await page.goto(`/disputes/${disputeUlid}`);
        await expect(page.getByRole('img', { name: /photo 2 of 2$/ })).toBeVisible();
        await check(page, name('dispute-open'));

        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await stub(
          page,
          {
            ...tasks.workerDisputed,
            status: 'completed',
            dispute: { ...disputeBlock, status: 'resolved' },
          },
          disputeSplit,
        );
        await page.goto(`/disputes/${disputeUlid}`);
        await expect(page.getByRole('region', { name: 'Points split' })).toBeVisible();
        await check(page, name('dispute-split'));
      });

      test('Wallet, History, Add points and Cash out with its confirm sheet pass axe', async ({
        page,
      }) => {
        await stub(page, tasks.open);
        await page.goto('/wallet');
        await expect(page.getByRole('region', { name: 'Available' })).toContainText('380 pts');
        await check(page, name('wallet'));
        await page.goto('/wallet/history');
        await expect(page.getByText(base.title).first()).toBeVisible();
        await check(page, name('history'));
        await page.goto('/wallet/add');
        await expect(page.getByRole('button', { name: /^Continue to GCash/ })).toBeVisible();
        await check(page, name('add-points'));
        await page.goto('/wallet/cash-out');
        await page.getByRole('button', { name: 'All 380' }).click();
        await check(page, name('cash-out'));
        await page.getByRole('button', { name: 'Review cash-out' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await check(page, name('cash-out-confirm'));
      });

      test('the cash-out status, payout accounts and Add payout account pass axe', async ({
        page,
      }) => {
        await stub(page, tasks.open);
        await page.goto(`/wallet/cash-outs/${cashOutUlid}`);
        await expect(page.getByRole('region', { name: 'Cash-out' })).toContainText('₱365');
        await check(page, name('cash-out-status'));
        await page.goto('/wallet/accounts');
        await expect(page.getByText('•••• 4567')).toBeVisible();
        await check(page, name('payout-accounts'));
        await page.goto('/wallet/accounts/new');
        await expect(
          page.getByRole('heading', { name: 'Add payout account' }).first(),
        ).toBeVisible();
        await check(page, name('add-payout'));
      });
    });
  }
}

test.describe('keyboard walk', () => {
  test.use({ viewport: { width: 360, height: 760 } });
  const focused = (page: Page) =>
    page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      return element.getAttribute('aria-label') ?? element.innerText.trim();
    });
  async function tabTo(page: Page, name: string | RegExp, max = 40) {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      const now = await focused(page);
      if (typeof name === 'string' ? now === name : name.test(now)) return;
    }
    throw new Error(`Tab never reached ${String(name)}`);
  }

  test('rate with the keyboard: a star, the comment and Send; Escape returns to Rate Ben', async ({
    page,
  }) => {
    await stub(page, tasks.posterPaid);
    await page.goto(`/tasks/${taskUlid}`);
    await expect(page.getByRole('button', { name: 'Rate Ben' })).toBeVisible();
    await tabTo(page, 'Rate Ben');
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Rate Ben' });
    await expect(sheet).toBeVisible();
    await tabTo(page, '1 of 5: Poor', 10);
    for (const next of ['2 of 5: Fair', '3 of 5: Okay', '4 of 5: Good']) {
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => focused(page)).toBe(next);
    }
    // Arrows choose as they move, but Radix does so on a timer a loaded machine can miss; Space always chooses.
    await page.keyboard.press('Space');
    await expect(sheet.getByRole('radio', { name: '4 of 5: Good' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await page.keyboard.press('Tab');
    await page.keyboard.type('Salamat!');
    await expect(sheet.getByRole('textbox', { name: 'Comment' })).toHaveValue('Salamat!');
    await tabTo(page, 'Send rating', 5);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect.poll(() => focused(page)).toBe('Rate Ben');
  });

  test('report a task with the keyboard; Escape returns to the ⋯ button', async ({ page }) => {
    await stub(page, tasks.open);
    await page.goto(`/tasks/${taskUlid}`);
    await expect(page.getByRole('button', { name: 'More: report this task' })).toBeVisible();
    await tabTo(page, 'More: report this task');
    await page.keyboard.press('Enter');
    await tabTo(page, 'Report this task', 5);
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Report this task' });
    await expect(sheet).toBeVisible();
    await tabTo(page, 'Scam or pay outside the app', 10);
    for (const next of [
      'Harassment or threats',
      'Not allowed on Bayanihan',
      'Fake profile or task',
      'Spam',
    ]) {
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => focused(page)).toBe(next);
    }
    await page.keyboard.press('Space');
    await expect(sheet.getByRole('radio', { name: /^Spam/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect.poll(() => focused(page)).toBe('More: report this task');
  });

  test('the problem form: reasons, statement and the button in order', async ({ page }) => {
    await stub(page, tasks.posterProof);
    await page.goto(`/tasks/${taskUlid}/problem`);
    await expect(page.getByRole('button', { name: 'Report and hold 400 pts' })).toBeVisible();
    await tabTo(page, /^Not done\n/);
    await page.keyboard.press('Space');
    await expect(page.getByRole('radio', { name: /^Not done The work/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await tabTo(page, '', 10);
    await page.keyboard.type('Kalahati lang ang nalinis.');
    await expect(page.getByRole('textbox').first()).toHaveValue('Kalahati lang ang nalinis.');
    await tabTo(page, 'Report and hold 400 pts', 10);
  });

  test('cash out with the keyboard: Review opens the sheet, Escape returns to Review', async ({
    page,
  }) => {
    await stub(page, tasks.open);
    await page.goto('/wallet/cash-out');
    await expect(page.getByRole('button', { name: 'All 380' })).toBeVisible();
    await tabTo(page, 'All 380');
    await page.keyboard.press('Enter');
    await tabTo(page, 'Review cash-out', 6);
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('dialog');
    await expect(confirm.getByRole('button', { name: 'Cash out 380 pts' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(confirm).toBeHidden();
    await expect.poll(() => focused(page)).toBe('Review cash-out');
  });
});
