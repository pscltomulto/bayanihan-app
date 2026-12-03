import { readFileSync } from 'node:fs';
import { expect, test } from './support/test';

type Ref = [file: string, title: string];

// The states come from the coverage table in design/i4-plan.html; this maps each one to the tests that cover it.
const covered: Record<string, Record<string, Ref[]>> = {
  Welcome: {
    default: [['e2e/sign-in.spec.ts', 'Welcome, English and Filipino']],
    Filipino: [['src/i18n/i18n.test.tsx', 'the toggle switches the Welcome copy to Filipino']],
    offline: [['src/auth/auth.test.tsx', 'which says signing in needs a connection']],
    'update ready': [['src/auth/auth.test.tsx', 'Welcome shows the update prompt']],
  },
  'Phone number': {
    'empty, typing': [['src/screens/auth/PhoneScreen.test.tsx', 'typing groups the number']],
    'invalid number (422)': [
      ['e2e/api/sign-in.spec.ts', 'a number the API refuses shows its real 422'],
    ],
    sending: [['src/screens/auth/PhoneScreen.test.tsx', 'while sending, the button says so']],
    'too many codes with countdown (429)': [
      ['e2e/api/sign-in.spec.ts', 'asking again within a minute is refused with a countdown'],
    ],
    offline: [['e2e/api/sign-in.spec.ts', 'offline, nothing is sent']],
    'server error': [['e2e/api/sign-in.spec.ts', 'a server error (simulated']],
  },
  Code: {
    'empty with autofill': [['src/screens/auth/CodeScreen.test.tsx', 'one field for SMS autofill']],
    typing: [['src/screens/auth/CodeScreen.test.tsx', 'the sixth digit sends the code once']],
    checking: [['src/screens/auth/CodeScreen.test.tsx', 'the sixth digit sends the code once']],
    'wrong code with tries left (422)': [
      ['e2e/api/code.spec.ts', 'wrong codes count down the real tries left'],
    ],
    'expired (422)': [['e2e/api/code.spec.ts', 'an expired code says so']],
    'locked after 5 (429)': [['src/screens/auth/CodeScreen.test.tsx', 'five wrong codes lock it']],
    'resend countdown': [['src/screens/auth/CodeScreen.test.tsx', 'Resend waits for resend_in']],
    'resend ready': [['src/screens/auth/CodeScreen.test.tsx', 'Resend waits for resend_in']],
    'resend refused (429)': [
      ['e2e/api/code.spec.ts', 'a new one within a minute is refused with a real 429'],
    ],
    'account closed (403)': [
      ['e2e/api/code.spec.ts', 'an account closed between asking and entering the code'],
    ],
    'offline, sent when back': [['e2e/api/code.spec.ts', 'offline, the code waits']],
  },
  'Before you start': {
    default: [['e2e/api/consent.spec.ts', 'a new account must accept first']],
    'Terms and Privacy open': [
      [
        'src/screens/auth/StartScreen.test.tsx',
        'is shown whenever the account still needs to accept',
      ],
      ['src/screens/auth/LegalScreen.test.tsx', 'Terms of Service and the Privacy notice open'],
    ],
    '"Not now" signs out': [
      ['e2e/api/consent.spec.ts', 'Not now signs it out for real'],
      ['src/screens/auth/StartScreen.test.tsx', 'Not now after the session already ended'],
    ],
    saving: [['src/screens/auth/StartScreen.test.tsx', 'while saving the button says so']],
    'save failed': [
      ['src/screens/auth/StartScreen.test.tsx', 'a failed save says so and keeps the button'],
    ],
  },
  'First run': {
    'tier 0 checklist': [
      ['e2e/api/consent.spec.ts', 'opens the first run with the real missing fields'],
    ],
    '"Look around first"': [
      ['src/screens/auth/StartScreen.test.tsx', 'lists what is done and what is left'],
    ],
  },
  'Browse setup card': {
    'tier 0 only': [['src/screens/auth/StartScreen.test.tsx', 'a tier 1 account sees no card']],
    '"N of 5 done"': [
      ['src/screens/auth/StartScreen.test.tsx', 'a tier 0 account sees how far its profile is'],
    ],
    'hidden for the visit': [
      ['src/screens/auth/StartScreen.test.tsx', '× hides it for this visit'],
      ['src/screens/auth/StartScreen.test.tsx', 'the hidden card comes back after signing out'],
    ],
  },
  'Profile setup': {
    empty: [['src/screens/profile/ProfileScreen.test.tsx', 'shows how far it is']],
    'partly done': [['e2e/api/profile.spec.ts', 'name, bio and photo are saved for real']],
    'photo source': [
      ['src/screens/profile/ProfileScreen.test.tsx', 'a chosen photo is made smaller and uploaded'],
    ],
    'uploading with %': [
      ['src/screens/profile/ProfileScreen.test.tsx', 'a chosen photo is made smaller and uploaded'],
    ],
    'photo refused (422)': [
      ['src/screens/profile/ProfileScreen.test.tsx', 'a photo the API refuses'],
      ['e2e/api/profile.spec.ts', 'the API refuses a one-letter name and a GIF photo with 422'],
    ],
    'field errors (422)': [
      ['src/screens/profile/ProfileScreen.test.tsx', 'a 422 from the API lands on its field'],
      ['e2e/api/profile.spec.ts', 'the API refuses a one-letter name and a GIF photo with 422'],
    ],
    saving: [['src/screens/profile/ProfileScreen.test.tsx', 'while saving the button says so']],
    'offline, entries kept': [
      ['src/screens/profile/ProfileScreen.test.tsx', 'offline: says the entries are kept'],
      ['src/screens/profile/ProfileScreen.test.tsx', "one account's kept entries never show"],
    ],
    'suspended (403)': [
      ['e2e/api/profile.spec.ts', 'a suspended account sees the real reason'],
      ['src/screens/profile/ProfileScreen.test.tsx', 'a photo refused as suspended'],
    ],
    'too many (429)': [['e2e/api/profile.spec.ts', 'too many saves (simulated']],
    'signed out (401)': [
      ['src/screens/profile/ProfileScreen.test.tsx', 'a save answered 401 ends the session'],
    ],
  },
  'Barangay picker': {
    loading: [['src/screens/profile/barangay-skills.test.tsx', 'shows a skeleton while loading']],
    list: [['src/screens/profile/barangay-skills.test.tsx', 'shows a skeleton while loading']],
    search: [['src/screens/profile/barangay-skills.test.tsx', 'no match says so']],
    'no match': [['src/screens/profile/barangay-skills.test.tsx', 'no match says so']],
    chosen: [['e2e/api/tier1.spec.ts', 'finishes its profile through the screens']],
    'could not load': [
      ['src/screens/profile/barangay-skills.test.tsx', 'a failed load offers Try again'],
    ],
  },
  'You can now post + skills': {
    success: [['e2e/api/tier1.spec.ts', 'reaches tier 1 and saves 5 skills']],
    'up to 5 chosen': [['e2e/api/tier1.spec.ts', 'reaches tier 1 and saves 5 skills']],
    '6th blocked': [['e2e/api/tier1.spec.ts', 'reaches tier 1 and saves 5 skills']],
    saving: [
      ['src/screens/profile/barangay-skills.test.tsx', 'while saving the button shows it is busy'],
    ],
    'failed (422)': [
      ['src/screens/profile/barangay-skills.test.tsx', 'a failed save says so; Skip still leaves'],
    ],
    skipped: [
      ['src/screens/profile/barangay-skills.test.tsx', 'a failed save says so; Skip still leaves'],
      [
        'src/screens/profile/barangay-skills.test.tsx',
        'nothing chosen: Start browsing sends nothing',
      ],
    ],
  },
  'Me cards': {
    loading: [['src/screens/me/MeScreen.test.tsx', 'has no skeleton of its own']],
    'tier 0': [['e2e/api/me.spec.ts', 'a new account sees Finish your profile']],
    'tier 1': [['e2e/api/me.spec.ts', 'a tier 1 account is offered the ID check']],
    'tier 2': [['e2e/api/me.spec.ts', 'a real approval makes tier 2']],
    'ID pending': [['e2e/api/me.spec.ts', 'after a real submit the check waits for review']],
    rejected: [['e2e/api/me.spec.ts', 'a real rejection shows its reason']],
    approved: [['e2e/api/me.spec.ts', 'a real approval makes tier 2']],
    're-verify needed': [['e2e/api/me.spec.ts', 'the 90-day stamps change the card']],
    'account review': [['e2e/api/me.spec.ts', 'the 90-day stamps change the card']],
    offline: [['src/screens/me/MeScreen.test.tsx', 'offline: shows the profile from this visit']],
  },
  'What tiers mean': {
    'you are at tier 0, 1, 2': [
      ['src/screens/me/MeScreen.test.tsx', 'is on %s and the next step is offered'],
      ['src/screens/me/MeScreen.test.tsx', 'at tier 2 there is nothing left to do'],
    ],
  },
  'Verify your ID: intro': {
    default: [['src/screens/verify/verify-flow.test.tsx', 'lists what is needed']],
    'ID type list': [['src/screens/verify/verify-flow.test.tsx', 'lists what is needed']],
    'consent ticked / not': [['src/screens/verify/verify-flow.test.tsx', 'lists what is needed']],
    're-verification wording': [
      ['src/screens/verify/verify-flow.test.tsx', 're-verification explains why'],
    ],
    'finish profile first (403)': [
      ['src/screens/verify/verify-flow.test.tsx', 'tier 0 is asked to finish the profile first'],
      ['src/screens/verify/verify-flow.test.tsx', 'refused as below tier 1, the intro asks'],
      ['e2e/api/verify.spec.ts', 'tier 0 with 403 (request level)'],
    ],
    'already waiting (409)': [
      ['src/screens/verify/verify-flow.test.tsx', 'a check already waiting says so'],
      ['src/screens/verify/verify-flow.test.tsx', 'a check already waiting refreshes the account'],
      ['e2e/api/verify.spec.ts', 'the API answers a second check with 409'],
    ],
    'already verified (409)': [
      [
        'src/screens/verify/verify-flow.test.tsx',
        'an account already verified is shown its ID check',
      ],
    ],
  },
  'ID camera': {
    'before the camera': [
      ['src/screens/verify/camera.test.tsx', 'opens the rear camera with a frame'],
    ],
    'browser asks': [['e2e/camera.spec.ts', 'the fake camera captures the ID and the selfie']],
    'live with frame': [
      ['src/screens/verify/camera.test.tsx', 'opens the rear camera with a frame'],
    ],
    'check photo': [['e2e/camera.spec.ts', 'the fake camera captures the ID and the selfie']],
    'camera blocked': [['e2e/camera.spec.ts', 'a refused camera falls back to the upload path']],
    'desktop upload': [
      ['src/screens/verify/camera.test.tsx', 'on a computer, Take ID photo opens the upload path'],
    ],
    'tip after a blurry rejection': [
      ['src/screens/verify/camera.test.tsx', 'after a blurry rejection the camera shows'],
    ],
  },
  'Selfie camera': {
    'live with oval and tips': [
      ['src/screens/verify/camera.test.tsx', 'the front camera takes the selfie'],
    ],
    'check selfie': [['src/screens/verify/camera.test.tsx', 'the front camera takes the selfie']],
    'camera blocked': [
      ['src/screens/verify/camera.test.tsx', 'a blocked front camera offers the selfie upload'],
    ],
    'desktop upload': [
      ['src/screens/verify/camera.test.tsx', 'on a computer, Take ID photo opens the upload path'],
      ['src/screens/verify/camera.test.tsx', 'the selfie upload opens the front camera'],
    ],
  },
  'Check and send': {
    ready: [['e2e/api/verify.spec.ts', 'sends its ID and selfie for real']],
    'sending with %': [
      ['src/screens/verify/verify-flow.test.tsx', 'while sending it shows progress'],
    ],
    'failed, photos kept': [
      ['src/screens/verify/verify-flow.test.tsx', 'a failed send keeps the photos'],
    ],
    offline: [['src/screens/verify/verify-flow.test.tsx', 'offline: says the photos are kept']],
    'file refused (422)': [
      ['src/screens/verify/verify-flow.test.tsx', 'a refusal is explained'],
      ['e2e/api/verify.spec.ts', 'a GIF and a missing consent with 422'],
    ],
    'suspended (403)': [['src/screens/verify/verify-flow.test.tsx', 'a refusal is explained']],
    'too many (429)': [
      ['src/screens/verify/verify-flow.test.tsx', 'too many tries shows the wait'],
    ],
    sent: [['e2e/api/verify.spec.ts', 'sends its ID and selfie for real']],
  },
  'ID check details': {
    loading: [['src/screens/verify/status-and-blocked.test.tsx', 'loading shows a placeholder']],
    pending: [['src/screens/verify/status-and-blocked.test.tsx', 'pending says when it was sent']],
    approved: [['src/screens/verify/status-and-blocked.test.tsx', 'approved says when']],
    'rejected: blurry, name mismatch, expired, other': [
      ['e2e/api/status.spec.ts', 'rejection shows its reason and its own way forward'],
    ],
    'under 18 (no resend)': [
      ['e2e/api/status.spec.ts', 'rejection shows its reason and its own way forward'],
      ['src/screens/verify/verify-flow.test.tsx', 'an account refused as under 18 sees that state'],
    ],
    'never sent': [['src/screens/verify/status-and-blocked.test.tsx', 'never sent']],
    'could not load': [
      ['src/screens/verify/status-and-blocked.test.tsx', 'a failed load offers Try again'],
    ],
  },
  'Welcome-back notices': {
    'verify again (once)': [
      ['e2e/api/me.spec.ts', 'the 90-day stamps change the card'],
      [
        'src/screens/verify/status-and-blocked.test.tsx',
        'a tier 2 account stamped for re-verification sees the sheet once',
      ],
      [
        'src/screens/verify/status-and-blocked.test.tsx',
        'a tier 1 account stamped for re-verification gets no sheet',
      ],
    ],
    'account review (once)': [
      ['e2e/api/me.spec.ts', 'the 90-day stamps change the card'],
      [
        'src/screens/verify/status-and-blocked.test.tsx',
        'an account under review sees its sheet once',
      ],
      ['src/screens/verify/status-and-blocked.test.tsx', 'a reason that ended is forgotten'],
    ],
  },
  'Blocked "Post a task"': {
    'profile not finished': [['e2e/api/status.spec.ts', 'a real tier 0 account opening +']],
    'verify again': [
      ['src/screens/verify/status-and-blocked.test.tsx', 'shows its screen and the way forward'],
    ],
    'under review': [
      ['src/screens/verify/status-and-blocked.test.tsx', 'shows its screen and the way forward'],
    ],
    suspended: [
      [
        'src/screens/verify/status-and-blocked.test.tsx',
        'suspended shows the reason; closed says so',
      ],
    ],
    closed: [
      [
        'src/screens/verify/status-and-blocked.test.tsx',
        'suspended shows the reason; closed says so',
      ],
    ],
  },
  'You were signed out': {
    'any 401: sign-in screen, number kept': [
      ['e2e/api/session-expired.spec.ts', 'the next request opens Session expired'],
    ],
  },
};

function tableStates() {
  const html = readFileSync('design/i4-plan.html', 'utf8');
  const start = html.indexOf('id="coverage"');
  const table = html.slice(start, html.indexOf('</table>', start));
  return [...table.matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td>/g)].flatMap(([, screen, states]) =>
    states!.split(';').map((state) => `${screen} / ${state.trim()}`),
  );
}

// A title counts only where a test is declared with it: test('…'), it('…') or test.each(…)('…').
function declaredTitles(file: string) {
  const source = readFileSync(file, 'utf8');
  const quoted = /(?:\b(?:test|it)|\))\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  return [...source.matchAll(quoted)].map(([, , title]) => title!.replace(/\\(.)/g, '$1'));
}

const files = [
  ...new Set(
    Object.values(covered).flatMap((states) =>
      Object.values(states)
        .flat()
        .map(([file]) => file),
    ),
  ),
];

test('every state in the U1 coverage table maps to tests, and only to table states', () => {
  const mapped = Object.entries(covered).flatMap(([screen, states]) =>
    Object.keys(states).map((state) => `${screen} / ${state}`),
  );
  const table = tableStates();
  expect(table.length).toBeGreaterThan(80);
  expect(table.filter((state) => !mapped.includes(state))).toEqual([]);
  expect(mapped.filter((state) => !table.includes(state))).toEqual([]);
});

test('every mapped test is declared with that title', () => {
  const missing = Object.values(covered)
    .flatMap((states) => Object.values(states).flat())
    .filter(([file, title]) => !declaredTitles(file).some((declared) => declared.includes(title)))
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
