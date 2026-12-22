import { readFileSync } from 'node:fs';
import { expect, test } from './support/test';

type Ref = [file: string, title: string];

// The states come from the coverage table in design/i8-plan.html; this maps each one to the tests that
// cover it, or to the reason it is not built in I8.
const bellAndList = 'src/screens/notifications/Notifications.test.tsx';
const noticesSpec = 'e2e/api/notifications.spec.ts';
const kinds = 'src/notifications/kinds.test.ts';
const kit = 'e2e/api/me-kit.spec.ts';
const push = 'src/screens/me/PushSettings.test.tsx';
const hub = 'src/screens/me/MeHub.test.tsx';
const hubSpec = 'e2e/api/me-hub.spec.ts';
const me = 'src/screens/me/MeScreen.test.tsx';
const meSpec = 'e2e/api/me.spec.ts';
const edit = 'src/screens/me/EditProfile.test.tsx';
const editSpec = 'e2e/api/edit-profile.spec.ts';
const user = 'src/screens/user/UserScreen.test.tsx';
const userSpec = 'e2e/api/profile-public.spec.ts';
const report = 'src/screens/trust/Report.test.tsx';
const devices = 'src/screens/me/Devices.test.tsx';
const devicesSpec = 'e2e/api/devices-language.spec.ts';
const sweep = 'e2e/u8-sweep.spec.ts';
const filSweep = 'e2e/fil-sweep.spec.ts';
const consent = 'e2e/api/consent.spec.ts';
const loopEn = 'e2e/api/core-loop-en.spec.ts';
const loopFil = 'e2e/api/core-loop-fil.spec.ts';
const stubbedLoop = 'e2e/core-loop.spec.ts';
const headers = 'e2e/headers.spec.ts';

const realPick =
  'done when: a real pick lights the bell within 60 s; opening the notice reads it on the API';
const allList =
  'Ben, All: by day, unread first in bold with a dot and “Unread.” for screen readers';
const unknown = 'an unknown kind shows its text with no link';
const meOffline =
  'offline: the profile from this visit; language and sign out wait for a connection';
const english = 'done when: the core loop in English, sign-in to cash-out, axe on every screen';
const filipino = 'done when: the core loop in Filipino, sign-in to cash-out, axe on every screen';
const stubbed = 'core loop in ${name}: notice → task → confirm → rate → cash out';
const real422 =
  'the API’s own 422s: name too short and too long, about over 300, a barangay it does not serve, a photo that is not one';
const realSaves =
  'done when: real saves of name, about, barangay, photo and skills (3 of 5, then 5 of 5)';
const webPush = 'waits for web push (plan question 4): Notifications settings say Coming soon';
const host = 'waits for the host (T12): no domain, server or staging API yet';

const covered: Record<string, Record<string, Ref[]>> = {
  'Bell (every tab)': {
    '2 unread': [
      [bellAndList, 'shows the unread count from per_page=1, and nothing when none is unread'],
      [noticesSpec, realPick],
    ],
    '9+': [[bellAndList, 'above nine reads 9+']],
    none: [
      [bellAndList, 'shows the unread count from per_page=1, and nothing when none is unread'],
    ],
    'offline keeps the last count': [
      [bellAndList, 'asks with per_page=1, again on focus, and keeps the last count offline'],
    ],
  },
  Notifications: {
    all: [
      [bellAndList, allList],
      [sweep, 'the bell, the list and both notice sheets pass axe'],
    ],
    unread: [[bellAndList, 'Unread shows only unread notices']],
    'after one opened': [
      [
        bellAndList,
        'opening one marks it read and goes where it points; back, the count is one less',
      ],
      [noticesSpec, realPick],
    ],
    'all read': [
      [bellAndList, 'Mark all read sends one request without ids; nothing is unread after'],
    ],
    'poster notices': [[bellAndList, 'Ana sees her poster notices, each pointing at her task']],
    loading: [[bellAndList, 'loading shows a placeholder list']],
    empty: [[bellAndList, 'empty: nothing yet, and a way to browse tasks']],
    'unread empty': [[bellAndList, 'unread empty: all caught up, and Show all']],
    error: [[bellAndList, 'error: your notices are safe, and Try again']],
    offline: [
      [bellAndList, 'offline: the notices from this visit with their time; marking read waits'],
    ],
    'next page failed': [
      [bellAndList, 'next page failed: the first page stays and Try again loads it'],
    ],
    '422 cursor': [[bellAndList, 'a 422 cursor reloads the list from the top once and says so']],
    '429': [[bellAndList, '429 on the next page counts down before Load more works again']],
    end: [[bellAndList, allList]],
  },
  'Where each notice opens': {
    'each of the 27 kinds': [
      [kinds, '%s'],
      [kinds, 'the table names all 27 kinds and only those'],
      [kinds, 'a task notice without its task opens nothing rather than a broken address'],
      [kit, 'a real pick gives Ben an accepted notice; reading it drops his unread count'],
      [sweep, 'the bell, a notice and its task, by keyboard alone'],
    ],
    'unknown kind': [
      [kinds, 'an unknown kind opens nothing and has a plain bell'],
      [bellAndList, unknown],
    ],
  },
  'Notice sheets': {
    new_sign_in: [
      [
        bellAndList,
        'new_sign_in opens a sheet; Sign out everywhere asks first, then revokes every session',
      ],
      [bellAndList, 'new_sign_in: It was me closes the sheet and marks it read'],
      [
        noticesSpec,
        'new sign-in: Sign out everywhere ends this session and the other phone’s for real',
      ],
    ],
    account_warning: [
      [bellAndList, 'account_warning opens the full staff note, from the Bayanihan team, with OK'],
      [noticesSpec, 'a staff warning opens in full from the Bayanihan team'],
    ],
    'unknown kind': [[bellAndList, unknown]],
  },
  'Notifications settings': {
    'coming soon': [
      [push, 'push is Coming soon: no permission prompt, no subscription, no device sent'],
    ],
  },
  Me: {
    Ben: [
      [
        hub,
        'Ben: header with tier, standing and rating, then You, App and Account, with Sign out last',
      ],
      [hubSpec, 'Ben, ID verified, sees his hub: tier, standing, rating rows and his real points'],
    ],
    Ana: [[hub, 'Ana: tier 1 and the next step, and a link to every page']],
    installed: [[hub, 'installed: no Install app row']],
    'tier 0': [
      [me, 'tier 0: finish your profile, with its progress and the tiers link'],
      [hub, 'tier 0 has no skills yet'],
      [meSpec, 'a new account sees Finish your profile'],
    ],
    'ID pending': [
      [me, 'ID check pending: when it was sent'],
      [meSpec, 'after a real submit the check waits for review, with when it was sent'],
    ],
    rejected: [
      [me, 'ID check rejected: the reason, a new try and the details'],
      [meSpec, 'a real rejection shows its reason'],
    ],
    're-verify': [
      [me, 're-verification needed'],
      [meSpec, 'a real approval makes tier 2; the 90-day stamps change the card'],
    ],
    'account review': [[me, 'account review']],
    suspended: [
      [hub, 'suspended: the reason from our team, what still works, and Help and safety'],
      [hub, 'suspended, in Filipino: the reason the team wrote stays marked English'],
      [hubSpec, 'a suspended account sees the reason from our team on Me'],
    ],
    loading: [
      [
        me,
        'has no skeleton of its own: the account loads at start-up, so the boot state shows until it arrives',
      ],
    ],
    error: [[hub, 'error with nothing loaded offers to try again']],
    offline: [[hub, meOffline]],
    '429': [
      [hub, '429 with nothing loaded counts down, then asks again'],
      [hub, '429 on a refresh keeps the profile and says when it refreshes'],
    ],
  },
  'Edit profile and skills': {
    prefilled: [
      [edit, 'prefilled, Save off until something changes, then only the changed field is sent'],
    ],
    changed: [
      [edit, 'prefilled, Save off until something changes, then only the changed field is sent'],
      [edit, 'the barangay is held until Save and sent with the other changes'],
    ],
    saving: [[edit, 'saving: the button says so and the form waits for the answer']],
    saved: [[editSpec, realSaves]],
    'photo uploading': [[edit, 'photo uploading: says so and the photo button waits']],
    '3 of 5': [
      [
        edit,
        'skills: 3 of 5 chosen; a sixth tap explains the limit; a change sends PUT with the keys',
      ],
      [editSpec, realSaves],
    ],
    '5 of 5': [[editSpec, realSaves]],
    'one part failed': [
      [
        edit,
        'one of two requests failed: the saved part stays, Try skills again sends only skills',
      ],
    ],
    'no skills': [[edit, 'none chosen sends an empty list']],
    '422 name too short': [
      [edit, '422 name blank and too short come back under the field'],
      [editSpec, real422],
    ],
    '422 name too long': [[editSpec, real422]],
    '422 about': [
      [edit, 'about over 300 counts what to remove'],
      [editSpec, real422],
    ],
    '422 barangay': [
      [edit, 'a barangay the API refuses says so'],
      [editSpec, real422],
    ],
    '422 photo type': [[editSpec, real422]],
    'photo too big': [
      [edit, 'a photo too big even after shrinking is refused on the phone, with the limit'],
    ],
    '429 photo': [[edit, '429 photo: Too many tries counts down, and the photo waits for it']],
    '429 save': [[edit, '429 counts down; Save waits for it']],
    '403': [
      [edit, '403 suspended: the page says editing is paused'],
      [
        editSpec,
        'a real suspension: saving is refused with 403 and the page says editing is paused',
      ],
    ],
    '5xx': [[edit, '5xx keeps the edits and says so']],
    offline: [[edit, 'offline: edits stay on the page and Save says it needs a connection']],
    'leave dialog': [[edit, 'leaving with changes asks first; Keep editing stays, Leave goes']],
  },
  'Your public profile': {
    'what neighbors see': [
      [edit, 'your own profile page notes it is what neighbors see, with no report menu'],
      [sweep, 'Me, its sheets and dialogs, and the pages it opens pass axe'],
    ],
  },
  "Another person's profile": {
    default: [
      [user, 'shows only the public profile and its reviews, each with the side it was for'],
      [userSpec, 'a real profile shows only public fields, and no reviews yet'],
    ],
    'report person': [
      [user, 'Report this person from the menu opens the report form; Cancel returns focus'],
    ],
    'report review': [
      [report, 'a review’s ⋯ reports the review; none on your own profile or reviews you wrote'],
    ],
    'next page': [
      [user, 'more reviews follow the cursor'],
      [user, 'a 422 on the next cursor: Try again starts the reviews over without it'],
    ],
    'no reviews': [[user, 'no reviews yet says when they come']],
    loading: [[user, 'loading shows a skeleton']],
    '404': [
      [user, 'an unknown person is not available'],
      [userSpec, 'an unknown person gets a real 404 and is not available'],
    ],
    offline: [[user, 'offline, the copy from this visit stays with its time']],
    '429': [[user, 'a 429 on the reviews counts down, then offers Try again']],
  },
  Standing: {
    good: [
      [edit, 'good, with the latest drop from the newest standing_lowered notice'],
      [
        editSpec,
        'standing: good at 100 with no drops, then a real drop to 90 shows as the latest change',
      ],
    ],
    fair: [[edit, 'fair and low say what that means']],
    low: [
      [edit, 'fair and low say what that means'],
      [editSpec, 'standing low: below 50 after real drops says our team takes a look'],
    ],
    'no drops': [[edit, 'no drops loaded says so']],
    offline: [[edit, 'standing offline: the page stays, with the time it was loaded']],
  },
  'Signed-in devices': {
    page: [[devices, 'this phone, when it signed in, and the two ways to sign out']],
    'sign out this phone dialog': [
      [devices, 'Sign out of this phone asks, then DELETEs the token'],
    ],
    'sign out everywhere dialog': [
      [devices, 'Sign out everywhere asks, revokes every token, and says so on Welcome'],
      [sweep, 'Sign out everywhere: the dialog takes focus, Escape returns it to the button'],
    ],
    sending: [
      [devices, 'sending: the dialog shows it is working and cannot be closed until the answer'],
    ],
    done: [
      [
        devicesSpec,
        'done when: Sign out everywhere in one browser ends the other’s session for real',
      ],
    ],
    offline: [[devices, 'offline: both buttons wait for a connection and say so']],
    '429': [[devices, '429 on revoke-all counts down in the dialog']],
  },
  Language: {
    sheet: [
      [sweep, 'Me, Language, Filipino and Save: the app turns Filipino and focus comes back'],
    ],
    saving: [
      [hub, 'saving: the button says so and waits; the account answers and the app is in Filipino'],
    ],
    Filipino: [
      [
        devicesSpec,
        'done when: a language set in Me in one browser applies in another after sign-in',
      ],
      [filSweep, '${path} is Filipino, complete and fits'],
      [filSweep, 'notice headings are Filipino; the line the API wrote is marked English'],
    ],
    '429': [[hub, '429: the sheet counts down and Save waits for it']],
    offline: [[hub, meOffline]],
    'suspended, this phone only': [
      [
        devicesSpec,
        'suspended: the language holds on this phone only and the account keeps its own',
      ],
    ],
  },
  'Sign out, help, closing': {
    'end of Me': [
      [
        hub,
        'Ben: header with tier, standing and rating, then You, App and Account, with Sign out last',
      ],
    ],
    'sign out dialog': [
      [hub, 'the dialog says what stays safe; Sign out ends the session and Welcome says so'],
      [hub, 'Cancel keeps you signed in and sends nothing'],
      [hub, 'a failed sign-out says so in the dialog'],
    ],
    'signed out': [
      [
        hubSpec,
        'sign out: a real DELETE, nothing personal left but the account’s own money keys, and signing in again works',
      ],
    ],
    offline: [[hub, meOffline]],
    'closing sheet': [
      [hub, 'Close my account explains there is no button yet and opens Help and safety'],
      [hub, 'Not now closes the sheet'],
    ],
    'help page': [
      [hub, 'the help page: topics that open, the support contact, and the legal pages'],
      [hub, 'a build without a support contact says one is coming, never a made-up address'],
    ],
  },
  'Done when': {
    'core loop in English with axe': [
      [loopEn, english],
      [stubbedLoop, stubbed],
    ],
    'core loop in Filipino with axe': [
      [loopFil, filipino],
      [stubbedLoop, stubbed],
    ],
    'consent recorded': [
      [
        consent,
        'accepting records the consent and opens the first run with the real missing fields',
      ],
      [consent, 'a new account must accept first; Not now signs it out for real'],
      [loopEn, english],
      [loopFil, filipino],
    ],
    'loop in CI with the policy on': [
      [stubbedLoop, stubbed],
      [
        headers,
        'under the policy the app starts, its service worker takes over, and nothing is blocked',
      ],
      [headers, '${path} is never cached and carries every security header'],
    ],
  },
};

const out: Record<string, Record<string, string>> = {
  'Notifications settings': {
    explainer: webPush,
    'turning on': webPush,
    on: webPush,
    blocked: webPush,
    iPhone: webPush,
    unsupported: webPush,
  },
  'Done when': {
    'staging loop over HTTPS': host,
    'production read-only check': host,
  },
};

function tableStates() {
  const html = readFileSync('design/i8-plan.html', 'utf8');
  const start = html.indexOf('id="coverage"');
  const table = html.slice(start, html.indexOf('</table>', start));
  const text = (cell: string) => cell.replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&');
  return [...table.matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td>/g)].flatMap(([, screen, states]) =>
    text(states!)
      .split(';')
      .map((state) => `${text(screen!)} / ${state.trim()}`),
  );
}

// A title counts only where a test is declared with it: test('…'), it('…') or test.each(…)('…').
function declaredTitles(file: string) {
  const source = readFileSync(file, 'utf8');
  const quoted = /(?:\b(?:test|it)|\))\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  return [...source.matchAll(quoted)].map(([, , title]) => title!.replace(/\\(.)/g, '$1'));
}

const keys = (map: Record<string, Record<string, unknown>>) =>
  Object.entries(map).flatMap(([screen, states]) =>
    Object.keys(states).map((state) => `${screen} / ${state}`),
  );

const files = [
  ...new Set(
    Object.values(covered).flatMap((states) =>
      Object.values(states)
        .flat()
        .map(([file]) => file),
    ),
  ),
];

test('every state in the U8 coverage table maps to tests or to a reason, and only to table states', () => {
  const mapped = keys(covered);
  const skipped = keys(out);
  const table = tableStates();
  expect(table.length).toBeGreaterThan(100);
  expect(mapped.filter((state) => skipped.includes(state))).toEqual([]);
  expect(table.filter((state) => !mapped.includes(state) && !skipped.includes(state))).toEqual([]);
  expect([...mapped, ...skipped].filter((state) => !table.includes(state))).toEqual([]);
});

test('every mapped test is declared with exactly that title', () => {
  const missing = Object.values(covered)
    .flatMap((states) => Object.values(states).flat())
    .filter(([file, title]) => !declaredTitles(file).includes(title))
    .map(([file, title]) => `${file}: ${title}`);
  expect(missing).toEqual([]);
});

test('no covering file skips or narrows its tests', () => {
  const narrowed = files.filter((file) =>
    /\b(?:test|it|describe)(?:\.describe)?\.(?:skip|fixme|only|todo)\b/.test(
      readFileSync(file, 'utf8'),
    ),
  );
  expect(narrowed).toEqual([]);
});
