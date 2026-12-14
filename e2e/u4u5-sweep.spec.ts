import { ana, ben, categories } from './fixtures/tasks';
import { FakeReverb } from './support/fake-reverb';
import { api, axe, cors, frames, noSideScroll } from './support/screens';
import { expect, test, type Page } from './support/test';

// Every I6 screen at 360, 768 and 1280 px in light and dark: axe, no side scroll and a review shot.
const taskUlid = '01JC4TASK0CA1NDAGAN0000T01';
const appUlid = '01JC4APP0BEN0000000000AB01';
const otherUlid = '01JC4APP0CARMA000000000AC1';
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const deadline = inDays(2);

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
  deadline_at: deadline,
  applicant_count: 2,
  applications_open: false,
  photos: [],
  poster: ana,
  my_application: null,
  proof_photos_required: true,
  started_at: null,
  proof_submitted_at: null,
  auto_release_at: null,
  completed_at: null,
  completed_by: null,
  worker: ben,
  work: { note: null, before_photos: [], after_photos: [] },
  chat_channel: `task.${taskUlid}.${ben.ulid}`,
  cancel_request: null,
  dispute: null,
  created_at: ago(600),
};
const location = {
  lat: 9.30187,
  lng: 123.29461,
  landmark: 'Tapat ng sari-sari store, asul na gate',
  address_text: 'Purok 3, Calindagan',
};
const posterExtra = {
  moderation: 'clean',
  location,
  applications_closed_reason: 'accepted',
  reopen_count: 0,
  checkin: { start_distance_m: 40, proof_distance_m: 35, flagged: false },
  no_start_cancel_at: inDays(1),
  cancel_reason: null,
  cancelled_at: null,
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
  },
  posterOpen: {
    ...base,
    ...posterExtra,
    status: 'open',
    my_role: 'poster',
    applications_open: true,
    applications_closed_reason: null,
    worker: null,
    work: null,
    chat_channel: null,
    no_start_cancel_at: null,
  },
  workerAssigned: {
    ...base,
    status: 'assigned',
    my_role: 'worker',
    location,
    cancel_request: { requested_by: 'poster', requested_at: ago(20), cooldown_until: null },
  },
  workerInProgress: {
    ...base,
    status: 'in_progress',
    my_role: 'worker',
    location,
    started_at: ago(90),
  },
  posterProof: {
    ...base,
    ...posterExtra,
    status: 'proof_submitted',
    my_role: 'poster',
    started_at: ago(180),
    proof_submitted_at: ago(30),
    auto_release_at: new Date(Date.now() + 23 * 3_600_000).toISOString(),
    work: {
      note: 'Tapos na po. Nasa sako sa likod ang mga dahon.',
      before_photos: [],
      after_photos: [],
    },
  },
};

const applicant = (ulid: string, who: typeof ben, note: string) => ({
  ulid,
  status: 'pending',
  note,
  earliest_start_at: inDays(1),
  distance_band: 'under_1_km',
  category_done: 3,
  shortlisted: ulid === appUlid,
  photos: [],
  poster_questions: 1,
  worker_questions: 1,
  max_questions: 3,
  worker: { ...who, tasks_done: 21 },
  created_at: ago(300),
  decided_at: null,
});
const carla = { ...ben, ulid: '01JC4CARMA0MENDE0000000CM1', display_name: 'Carla M.' };
const applicants = [
  applicant(appUlid, ben, 'Kaya ko po bukas ng umaga. May dala akong walis tingting at sako.'),
  applicant(otherUlid, carla, 'Taga Bantayan lang po ako, malapit lang.'),
];
const myApplication = {
  ulid: appUlid,
  status: 'pending',
  note: 'Kaya ko po bukas ng umaga.',
  earliest_start_at: inDays(1),
  photos: [],
  poster_questions: 1,
  worker_questions: 1,
  max_questions: 3,
  task: { ulid: taskUlid, title: base.title, points: base.points, deadline_at: deadline },
  created_at: ago(300),
  decided_at: null,
};
const questions = {
  data: [
    { from: 'poster', body: 'May sariling walis ka ba?', created_at: ago(200) },
    { from: 'worker', body: 'Opo, may dala po ako.', created_at: ago(190) },
  ],
  meta: { poster_questions: 1, worker_questions: 1, max_questions: 3 },
};
const say = (n: number, from: string, body: string, minutes: number) => ({
  ulid: `01JC4MSG00000000000000M00${n}`,
  from,
  type: from === 'system' ? 'system' : 'text',
  body,
  image_url: null,
  created_at: ago(minutes),
});
const thread = {
  data: [
    say(4, 'poster', 'Sige, bababa ako.', 5),
    say(3, 'worker', 'Nasa gate na po ako', 8),
    say(2, 'system', 'Maria started the task.', 90),
    say(1, 'poster', 'Hi! Nasa likod ng bahay ang walis.', 300),
  ],
  meta: { next_cursor: null, per_page: 30, unread_count: 1, locked_at: null },
};
const card = (status: string, extra = {}) => ({
  ulid: taskUlid,
  title: base.title,
  category: base.category,
  points: base.points,
  barangay: base.barangay,
  approx_location: base.approx_location,
  distance_km: null,
  deadline_at: deadline,
  applicant_count: 2,
  applications_open: status === 'open',
  cover_photo_url: null,
  poster: ana,
  is_mine: true,
  created_at: base.created_at,
  status,
  ...extra,
});
const list = (data: unknown[]) => ({ data, meta: { next_cursor: null, per_page: 20 } });

async function stub(page: Page, task: object) {
  await page.route(`${api}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const path = pathname.replace('/api/v1', '');
    const json = (body: unknown) => route.fulfill({ json: body, headers: cors });
    if (path === `/tasks/${taskUlid}`) return json({ data: task });
    if (path === `/tasks/${taskUlid}/applications`) {
      return json({
        data: applicants,
        meta: { sort: 'best_match', count: 2, shortlist_count: 1, max_shortlist: 5 },
      });
    }
    if (path === `/tasks/${taskUlid}/messages`) return json(thread);
    if (path === `/tasks/${taskUlid}/messages/read`) return json({ data: { unread_count: 0 } });
    if (path === `/applications/${appUlid}/messages`) return json(questions);
    if (path === `/applications/${appUlid}`) {
      return json({
        data: 'my_role' in task && task.my_role === 'poster' ? applicants[0] : myApplication,
      });
    }
    if (path === '/me/tasks') return json(list([card('open')]));
    if (path === '/me/jobs') return json(list([card('in_progress', { is_mine: false })]));
    if (path === '/me/applications') return json(list([myApplication]));
    return route.fallback();
  });
}

// Four screens and axe per test take a while on a busy machine.
test.describe.configure({ timeout: 90_000 });

// Party pages open the task channel; a fake Reverb answers so no socket leaves the machine.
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
  await page.screenshot({ path: `test-results/shots/u4u5-${name}.png` });
}

for (const { width, height } of frames) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${theme}`, () => {
      test.use({ viewport: { width, height }, colorScheme: theme });
      const name = (screen: string) => `${screen}-${width}-${theme}`;

      test('apply, my tasks and the worker’s application pass axe', async ({ page }) => {
        await stub(page, tasks.open);
        await page.goto(`/tasks/${taskUlid}/apply`);
        await expect(page.getByRole('button', { name: 'Send application' })).toBeVisible();
        await check(page, name('apply'));

        await page.goto('/my-tasks');
        await expect(page.getByText(base.title).first()).toBeVisible();
        await check(page, name('my-tasks'));
        await page.goto('/my-tasks?tab=applied');
        await expect(page.getByText(base.title).first()).toBeVisible();
        await check(page, name('my-tasks-applied'));

        await page.goto(`/applications/${appUlid}`);
        await expect(page.getByText('Opo, may dala po ako.')).toBeVisible();
        await check(page, name('application'));
      });

      test('applicants, the sort sheet, an applicant and the Pick sheet pass axe', async ({
        page,
      }) => {
        await stub(page, tasks.posterOpen);
        await page.goto(`/tasks/${taskUlid}/applicants`);
        await expect(page.getByRole('heading', { name: 'Ben S.' })).toBeVisible();
        await check(page, name('applicants'));
        await page.getByRole('button', { name: /^Sort: / }).click();
        await expect(page.getByRole('dialog', { name: 'Sort and filter' })).toBeVisible();
        await check(page, name('sort-sheet'));
        await page.keyboard.press('Escape');

        await page.goto(`/applications/${appUlid}?task=${taskUlid}`);
        await expect(page.getByRole('heading', { name: 'Ben S.', level: 2 })).toBeVisible();
        await check(page, name('applicant'));
        await page.getByRole('button', { name: 'Pick Ben for this task' }).click();
        await expect(page.getByRole('alertdialog', { name: 'Pick Ben S.?' })).toBeVisible();
        await check(page, name('pick-sheet'));
      });

      test('the worker’s work page with a cancel request, the Start sheet and the proof form pass axe', async ({
        page,
      }) => {
        await stub(page, tasks.workerAssigned);
        await page.goto(`/tasks/${taskUlid}`);
        await expect(page.getByRole('region', { name: 'Ana asked to cancel' })).toBeVisible();
        await check(page, name('work-worker'));
        await page.getByRole('button', { name: 'Start task' }).click();
        await expect(page.getByRole('dialog', { name: 'Start the task?' })).toBeVisible();
        await check(page, name('start-sheet'));

        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await stub(page, tasks.workerInProgress);
        await page.goto(`/tasks/${taskUlid}/proof`);
        await expect(page.getByRole('button', { name: 'Add at least 1 photo' })).toBeVisible();
        await check(page, name('proof'));
      });

      test('the poster’s work page, the Confirm sheet and the chat pass axe', async ({ page }) => {
        await stub(page, tasks.posterProof);
        await page.goto(`/tasks/${taskUlid}`);
        await expect(page.getByRole('button', { name: 'Confirm and pay Ben' })).toBeVisible();
        await check(page, name('work-poster'));
        await page.getByRole('button', { name: 'Confirm and pay Ben' }).click();
        await expect(page.getByRole('alertdialog', { name: 'Pay Ben now?' })).toBeVisible();
        await check(page, name('confirm-sheet'));
        await page.keyboard.press('Escape');

        await page.goto(`/tasks/${taskUlid}/chat`);
        await expect(page.getByText('Nasa gate na po ako')).toBeVisible();
        await check(page, name('chat'));
      });
    });
  }
}
