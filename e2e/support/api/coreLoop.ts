import AxeBuilder from '@axe-core/playwright';
import { expect, type Browser, type Page } from '@playwright/test';
import { dictionary } from '../dictionary';
import { resetRateLimits } from './artisan';
import { seedDraft } from './draft';
import { appUrl } from './env';
import {
  consentsFor,
  currentLegalVersions,
  idConsentsFor,
  languageOf,
  notificationsFor,
  seedTier2WithIdConsent,
} from './me';
import { codeSince, logMark } from './otp';
import { phone } from './phones';
import { signInByRequest } from './sign-in';
import { fundWallet, ledgerForTask } from './tasks';
import { cameraJpeg, jpeg } from './ui';
import {
  addPayoutAccount,
  cashOutCountByKey,
  cashOutStatus,
  cashOutsFor,
  ledgerGroupsOf,
  ledgerProblems,
} from './wallet';
import { userUlid } from './work';

type Language = 'en' | 'fil';
type Text = ReturnType<typeof dictionary>;

export const loopTitle = 'Linis ng bakuran sa Calindagan';
const spot = { latitude: 9.3068, longitude: 123.3054 };

function report(label: string, value: unknown) {
  console.log(`[artisan] ${label}: ${JSON.stringify(value)}`);
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The key's text with every {{value}} matching any name, for labels that carry a person's name.
const anyName = (text: Text, key: string) =>
  new RegExp(`^${escape(text(key, { name: '\u0000' })).replace('\u0000', '.+')}$`);

async function check(page: Page, language: Language) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('html')).toHaveAttribute('lang', language);
  expect(
    await page.evaluate(() => (window as { __i18nMisses?: string[] }).__i18nMisses ?? []),
  ).toEqual([]);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(results.violations).toEqual([]);
}

async function phoneOf(browser: Browser) {
  const context = await browser.newContext({
    baseURL: appUrl,
    permissions: ['geolocation'],
    geolocation: spot,
  });
  return { context, page: await context.newPage() };
}

// A new person picks their language on Welcome (decision 0003 #12); the account keeps it once the
// Terms are accepted. Signing in again picks nothing, so the account's language must come back.
async function signIn(page: Page, local: string, text: Text, language: Language, pick: boolean) {
  await page.goto('/welcome');
  if (pick)
    await page.getByRole('radio', { name: dictionary('en')(`language.${language}`) }).click();
  const start = page.getByRole('button', { name: text('welcome.continue') });
  await expect(start).toBeVisible();
  await check(page, language);
  await start.click();
  await page.getByRole('textbox', { name: text('phone.label') }).fill(local);
  await check(page, language);
  const mark = logMark();
  await page.getByRole('button', { name: text('phone.send') }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  const code = page.getByRole('textbox', { name: text('code.label') });
  await expect(code).toBeVisible();
  await check(page, language);
  await code.fill(codeSince(mark));
  await expect(page).not.toHaveURL(/\/sign-in/);
}

async function acceptAndFinishProfile(page: Page, text: Text, language: Language, name: string) {
  await expect(page).toHaveURL(/\/start$/);
  await expect(page.getByRole('heading', { level: 1, name: text('consent.title') })).toBeVisible();
  await check(page, language);
  const accepted = page.waitForResponse((response) => response.url().endsWith('/me/consents'));
  await page.getByRole('button', { name: text('consent.agree') }).click();
  expect((await accepted).status()).toBe(200);
  await expect(page).toHaveURL(/\/first-run$/);
  await check(page, language);

  await page.goto('/profile');
  await page.getByRole('button', { name: text('profile.addPhoto') }).click();
  await page
    .getByRole('dialog', { name: text('profile.photoSheet') })
    .getByLabel(text('profile.choosePhoto'))
    .setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await jpeg(page) });
  await expect(
    page.getByRole('progressbar', { name: text('profile.progress', { done: 2 }) }),
  ).toBeVisible();
  await page.getByRole('button', { name: new RegExp(escape(text('profile.barangay'))) }).click();
  const sheet = page.getByRole('dialog', { name: text('barangay.title') });
  await check(page, language);
  await sheet.getByRole('searchbox').fill('Calindagan');
  await sheet.getByRole('button', { name: 'Calindagan' }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('textbox', { name: text('profile.name') }).fill(name);
  await page
    .getByRole('textbox', { name: text('profile.bio') })
    .fill('Tumutulong sa gawaing bahay.');
  await check(page, language);
  await page.getByRole('button', { name: text('profile.save') }).click();
  await expect(page.getByRole('heading', { level: 1, name: text('tier1.title') })).toBeVisible();
  await check(page, language);
}

async function setLanguageInMe(page: Page) {
  const en = dictionary('en');
  const fil = dictionary('fil');
  await page.goto('/me');
  await page.getByRole('button', { name: new RegExp(`^${escape(en('meHub.language'))}`) }).click();
  const sheet = page.getByRole('dialog', { name: en('languageSheet.title') });
  await sheet.getByRole('radio', { name: en('language.fil') }).check();
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/me') && response.request().method() === 'PATCH',
  );
  await sheet.getByRole('button', { name: en('languageSheet.save') }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText(fil('languageSheet.saved_fil'))).toBeVisible();
  // While the sheet plays its closing animation the page behind it is still aria-hidden.
  await expect(sheet).toBeHidden();
  await check(page, 'fil');
}

async function signOut(page: Page, text: Text, language: Language) {
  await page.goto('/me');
  await page.getByRole('button', { name: text('meHub.signOut') }).click();
  const dialog = page.getByRole('alertdialog', { name: text('signOut.title') });
  await check(page, language);
  await dialog.getByRole('button', { name: text('signOut.confirm') }).click();
  await expect(page).toHaveURL(/\/welcome$/);
}

// Before the Terms and Privacy notice are accepted every write is refused; after, the same write goes through.
async function consentGate(local: string) {
  const fresh = await signInByRequest(local, { accept: false });
  const before = await fresh.api.patch('me', {
    headers: { 'X-CSRF-TOKEN': fresh.csrf },
    data: { bio: 'Bago pa lang.' },
  });
  const refused = (await before.json()) as { code: string };
  report('PATCH /me before consent', { status: before.status(), code: refused.code });
  expect(before.status()).toBe(403);
  expect(refused.code).toBe('CONSENT_REQUIRED');
  const versions = currentLegalVersions();
  const accepted = await fresh.api.post('me/consents', {
    headers: { 'X-CSRF-TOKEN': fresh.csrf },
    data: { terms_version: versions.terms, privacy_version: versions.privacy },
  });
  expect(accepted.status()).toBe(200);
  const after = await fresh.api.patch('me', {
    headers: { 'X-CSRF-TOKEN': fresh.csrf },
    data: { bio: 'Bago pa lang.' },
  });
  report('PATCH /me after consent', after.status());
  expect(after.status()).toBe(200);
  await fresh.api.dispose();
}

export async function coreLoop(browser: Browser, language: Language, block: number) {
  const text = dictionary(language);
  const ana = phone(block, 0);
  const ben = phone(block, 1);
  resetRateLimits();
  await consentGate(phone(block, 2));

  const poster = await phoneOf(browser);
  const worker = await phoneOf(browser);

  // Both sign in by code and accept. In Filipino, Ana picks it on Welcome and Ben in Me → Language.
  await signIn(poster.page, ana, text, language, true);
  await acceptAndFinishProfile(poster.page, text, language, 'Ana Reyes');
  const en = dictionary('en');
  await signIn(worker.page, ben, en, 'en', true);
  await acceptAndFinishProfile(worker.page, en, 'en', 'Ben Santos');
  if (language === 'fil') await setLanguageInMe(worker.page);

  seedTier2WithIdConsent(ben);
  addPayoutAccount(ben, '09171234567', { usableNow: true });
  fundWallet(ana, 1000);

  // Ana posts.
  await seedDraft(poster.page, userUlid(ana), {
    title: loopTitle,
    description: 'Walisin at linisin ang bakuran sa harap at likod.',
    spot: { lat: spot.latitude, lng: spot.longitude, accuracy: 30, at: Date.now() },
    points: 400,
  });
  await poster.page.goto('/post');
  await poster.page
    .getByRole('dialog', { name: text('post.resume.title') })
    .getByRole('button', { name: text('post.resume.continue') })
    .click();
  await expect(poster.page.getByRole('heading', { name: text('post.review.check') })).toBeVisible();
  await check(poster.page, language);
  const posted = poster.page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/tasks') && response.request().method() === 'POST',
  );
  await poster.page.getByRole('button', { name: text('post.review.post', { n: 400 }) }).click();
  const task = ((await (await posted).json()) as { data: { ulid: string } }).data.ulid;
  await check(poster.page, language);

  // Ben applies; Ana picks him.
  await worker.page.goto(`/tasks/${task}`);
  await expect(worker.page.getByRole('heading', { name: loopTitle })).toBeVisible();
  await check(worker.page, language);
  await worker.page.goto(`/tasks/${task}/apply`);
  await worker.page.getByLabel(text('apply.note')).fill('May walis at kalaykay po ako.');
  await check(worker.page, language);
  await worker.page.getByRole('button', { name: text('apply.send') }).click();
  await expect(worker.page.getByText(text('apply.sent'))).toBeVisible();
  await check(worker.page, language);

  await poster.page.goto(`/tasks/${task}/applicants`);
  await expect(
    poster.page.getByRole('link', { name: anyName(text, 'applicants.viewLabel') }),
  ).toBeVisible();
  await check(poster.page, language);
  await poster.page.getByRole('link', { name: anyName(text, 'applicants.viewLabel') }).click();
  await expect(
    poster.page.getByRole('button', { name: anyName(text, 'applicant.pick') }),
  ).toBeVisible();
  await check(poster.page, language);
  await poster.page.getByRole('button', { name: anyName(text, 'applicant.pick') }).click();
  const pick = poster.page.getByRole('alertdialog');
  await check(poster.page, language);
  await pick.getByRole('button', { name: anyName(text, 'applicant.pickConfirm') }).click();
  await expect(poster.page).toHaveURL(new RegExp(`/tasks/${task}$`));

  // Ben's bell shows the notice within a poll; the notice opens the task.
  await worker.page.goto('/');
  // Seeding the ID check and payout account leaves notices of their own; the pick adds one more.
  await expect.poll(() => notificationsFor(ben, 'accepted').length, { timeout: 30_000 }).toBe(1);
  const unread = notificationsFor(ben).filter((row) => !row.read).length;
  report(
    'Ben unread after the pick',
    notificationsFor(ben).map((row) => [row.kind, row.read]),
  );
  const bell = worker.page.getByRole('link', { name: text('notices.bell', { count: unread }) });
  await expect(bell).toBeVisible({ timeout: 70_000 });
  await check(worker.page, language);
  await bell.click();
  const notice = worker.page.getByRole('link', { name: new RegExp(escape(loopTitle)) });
  // The list is a fresh request after the bell; under a loaded machine it can take a while.
  await expect(notice).toBeVisible({ timeout: 20_000 });
  if (language === 'fil') {
    await expect(notice.locator('[lang="en"]').filter({ hasText: loopTitle })).toHaveCount(1);
  }
  await check(worker.page, language);
  await notice.click();
  await expect(worker.page).toHaveURL(new RegExp(`/tasks/${task}$`));
  const step = (page: Page) => page.locator('[aria-current="step"]');
  await expect(step(worker.page)).toContainText(text('work.step.picked'));
  await check(worker.page, language);

  // Start and proof.
  await worker.page.getByRole('button', { name: text('start.open') }).click();
  const start = worker.page.getByRole('dialog');
  await check(worker.page, language);
  await start.getByRole('button', { name: text('start.confirm') }).click();
  await expect(step(worker.page)).toContainText(text('work.step.started'));
  await worker.page.goto(`/tasks/${task}/proof`);
  const buffer = await cameraJpeg(worker.page, 31);
  await worker.page
    .getByLabel(
      new RegExp(`^${escape(text('photos.addLabel', { label: '\u0000' }).split('\u0000')[0]!)}`),
    )
    .setInputFiles({ name: 'after.jpg', mimeType: 'image/jpeg', buffer });
  await expect(
    worker.page.getByRole('img', { name: text('photos.photo', { n: 1 }) }),
  ).toBeVisible();
  await check(worker.page, language);
  await worker.page.getByRole('button', { name: text('proof.send') }).click();
  await expect(step(worker.page)).toContainText(text('work.step.sent'));

  // Ana confirms and rates; Ben rates back.
  await poster.page.goto(`/tasks/${task}`);
  const confirm = poster.page.getByRole('button', { name: anyName(text, 'confirm.open') });
  await expect(confirm).toBeVisible({ timeout: 20_000 });
  await check(poster.page, language);
  await confirm.click();
  await check(poster.page, language);
  await poster.page
    .getByRole('alertdialog')
    .getByRole('button', { name: text('confirm.confirm'), exact: true })
    .click();
  const paid = poster.page.getByRole('dialog', { name: anyName(text, 'rating.paidTitle') });
  await expect(paid).toBeVisible();
  await check(poster.page, language);
  await paid
    .getByRole('radio', { name: text('rating.starLabel', { n: 4, word: text('rating.star.4') }) })
    .click();
  const sheet = poster.page.getByRole('dialog', { name: anyName(text, 'rating.sheetTitle') });
  await sheet
    .getByRole('textbox', { name: text('rating.comment') })
    .fill('Maayos at mabilis. Salamat!');
  await check(poster.page, language);
  await sheet.getByRole('button', { name: text('rating.send') }).click();
  await expect(
    poster.page.getByRole('region', { name: anyName(text, 'rating.ask') }),
  ).toContainText(text('rating.hidden'));
  await check(poster.page, language);

  await worker.page.goto(`/tasks/${task}`);
  await worker.page.getByRole('button', { name: anyName(text, 'rating.rate') }).click();
  const back = worker.page.getByRole('dialog', { name: anyName(text, 'rating.sheetTitle') });
  await back
    .getByRole('radio', { name: text('rating.starLabel', { n: 5, word: text('rating.star.5') }) })
    .click();
  await check(worker.page, language);
  await back.getByRole('button', { name: text('rating.send') }).click();
  await expect(
    worker.page.getByRole('region', { name: anyName(text, 'rating.ask') }),
  ).toBeVisible();
  await check(worker.page, language);

  // Ben cashes out his 380 pts and sees it paid.
  const keys: string[] = [];
  worker.page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/wallet/cash-outs')) {
      keys.push(request.headers()['idempotency-key'] ?? '');
    }
  });
  await worker.page.goto('/wallet/cash-out');
  await worker.page.getByRole('button', { name: text('cashOut.all', { n: 380 }) }).click();
  await check(worker.page, language);
  await worker.page.getByRole('button', { name: text('cashOut.review') }).click();
  const review = worker.page.getByRole('dialog');
  await check(worker.page, language);
  await review.getByRole('button', { name: text('cashOut.confirm', { n: 380 }) }).click();
  await expect(worker.page).toHaveURL(/\/wallet\/cash-outs\/[0-9A-Za-z]{26}$/);
  const [cashOut] = cashOutsFor(ben);
  await expect.poll(() => cashOutStatus(cashOut!.ulid), { timeout: 30_000 }).toBe('paid');
  await worker.page.reload();
  await expect(
    worker.page.getByRole('region', { name: text('cashOutStatus.title') }),
  ).toContainText(text('cashOutStatus.status.paid'));
  await check(worker.page, language);

  // Both sign out and in again; the account's language holds.
  if (language === 'fil') {
    // Every phone in a run shares one address, and the OTP limits are keyed by it.
    resetRateLimits();
    for (const [one, local] of [
      [poster, ana],
      [worker, ben],
    ] as const) {
      await signOut(one.page, text, language);
      await one.page.evaluate(() => localStorage.removeItem('bayanihan.language'));
      await one.page.goto('/welcome');
      await expect(one.page.locator('html')).toHaveAttribute('lang', 'en');
      await signIn(one.page, local, dictionary('en'), 'en', false);
      await expect(one.page.locator('html')).toHaveAttribute('lang', 'fil');
      await check(one.page, 'fil');
    }
  }

  // What the database holds.
  const versions = currentLegalVersions();
  for (const [name, local] of [
    ['Ana', ana],
    ['Ben', ben],
  ] as const) {
    const rows = consentsFor(local);
    report(`${name} consents`, rows);
    expect(rows).toEqual(
      expect.arrayContaining([
        { kind: 'terms', version: versions.terms },
        { kind: 'privacy', version: versions.privacy },
      ]),
    );
  }
  const idRows = idConsentsFor(ben);
  report('Ben id_images consent', idRows);
  expect(idRows).toEqual([{ version: versions.id, verification: true }]);
  expect(keys).toHaveLength(1);
  report('cash-outs for the key', cashOutCountByKey(keys[0]!));
  expect(cashOutCountByKey(keys[0]!)).toBe(1);
  report(
    'task ledger groups',
    ledgerForTask(task).map((group) => [group.types, group.sum]),
  );
  for (const local of [ana, ben]) {
    const groups = ledgerGroupsOf(local);
    expect(groups.map((group) => group.rest)).toEqual(groups.map(() => 0));
  }
  const problems = ledgerProblems();
  report('ledger auditor', problems);
  expect(problems).toEqual([]);
  report('languages', { ana: languageOf(ana), ben: languageOf(ben) });
  expect(languageOf(ana)).toBe(language);
  expect(languageOf(ben)).toBe(language);

  for (const one of [poster, worker]) await one.context.close();
}
