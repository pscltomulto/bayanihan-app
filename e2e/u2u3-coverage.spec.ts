import { readFileSync } from 'node:fs';
import { expect, test } from './support/test';

type Ref = [file: string, title: string];

const browse = 'src/screens/browse/BrowseScreen.test.tsx';
const browseApi = 'e2e/api/browse.spec.ts';
const filters = 'src/screens/browse/FilterSheet.test.tsx';
const map = 'src/screens/browse/MapPanel.test.tsx';
const detail = 'src/screens/task/TaskScreen.test.tsx';
const bar = 'src/screens/task/TaskBar.test.tsx';
const user = 'src/screens/user/UserScreen.test.tsx';
const entry = 'src/screens/post/PostEntry.test.tsx';
const entryApi = 'e2e/api/post-entry.spec.ts';
const blocked = 'src/screens/verify/status-and-blocked.test.tsx';
const what = 'src/screens/post/StepWhat.test.tsx';
const where = 'src/screens/post/StepWhere.test.tsx';
const whereE2e = 'e2e/post-where.spec.ts';
const when = 'src/screens/post/StepWhen.test.tsx';
const whenApi = 'e2e/api/post-when.spec.ts';
const review = 'src/screens/post/Review.test.tsx';
const reviewE2e = 'e2e/post-review.spec.ts';
const reviewApi = 'e2e/api/post-review.spec.ts';
const flow = 'src/screens/post/PostFlow.test.tsx';
const posted = 'src/screens/post/Posted.test.tsx';
const afterApi = 'e2e/api/post-after.spec.ts';
const done = 'e2e/api/post-done.spec.ts';

// The states come from the coverage table in design/i5-plan.html; this maps each one to the tests that cover it.
const covered: Record<string, Record<string, Ref[]>> = {
  'Browse list': {
    'first open, newest across Dumaguete': [
      [browseApi, 'first open lists the real seeded tasks newest first'],
      [browse, 'first open lists the newest tasks across Dumaguete'],
    ],
    'Near me, 3 km nearest': [
      [browseApi, 'Near me with a Daro position sorts by the real distance within 3 km'],
    ],
    'Near me the first time': [[browse, 'Near me the first time asks the browser once']],
    'barangay chosen': [
      [browseApi, 'a barangay, a category and a lowest offer return the real subset'],
      [browse, 'a barangay chosen lists that barangay only'],
    ],
    'filters on with chips': [
      [browseApi, 'a barangay, a category and a lowest offer return the real subset'],
      [browse, 'filters on show as chips'],
    ],
    'tier 0 setup card': [[browse, 'a tier 0 account sees the setup card above the list']],
    'own task marked': [[browse, 'your own task is marked and opens your task page']],
    'first load skeletons': [[browse, 'first load shows card skeletons']],
    'pull to refresh': [[browse, 'pull to refresh asks for the first page again']],
    'next page': [
      [browseApi, 'the next page follows the real cursor to the end of the list'],
      [browse, 'the next page follows the cursor'],
    ],
    'end of list': [
      [browseApi, 'the next page follows the real cursor to the end of the list'],
      [browse, 'the end of a Near me list offers the next distance'],
    ],
    'quiet day': [[browse, 'a quiet day offers a wider area or posting a task']],
    'nothing matches the filters': [
      [browseApi, 'filters with no real match say so and clear'],
      [browse, 'nothing matching the filters names them and clears them'],
    ],
    'error with retry': [[browse, 'an error keeps the filters and retries']],
    'offline with saved results': [
      [browse, 'offline, the tasks from this visit stay with the time they were loaded'],
      [browse, 'opened offline with nothing loaded'],
    ],
    '429 with retry time': [[browse, 'a 429 keeps the list and counts down to the next try']],
    'invalid cursor reloads page 1': [
      [browseApi, 'a tampered cursor gets a real 422'],
      ['src/tasks/tasks.test.tsx', 'a 422 on the cursor refetches page 1 with no message'],
    ],
    '401 sign in again': [[browseApi, 'a real 401 after signing out everywhere']],
  },
  'Filter sheet': {
    'filters on': [[filters, 'a category and a lowest offer apply on Show tasks']],
    'nothing on': [[filters, 'nothing is filtered by default']],
    'location off, Nearest unavailable': [
      [filters, 'nothing is filtered by default, and Nearest waits for Near me'],
      [browse, 'Near me refused by the browser falls back to all of Dumaguete'],
    ],
    'location blocked, pick a barangay': [
      [filters, 'blocked location says so in the sheet and points to a barangay'],
      [browse, 'Near me refused by the browser falls back to all of Dumaguete'],
    ],
    'pick a barangay': [[filters, 'Pick a barangay opens the barangay list']],
  },
  Map: {
    'area tapped shows its card': [
      ['e2e/map.spec.ts', 'an area on the full map opens its card, and the card opens the task'],
    ],
    'Near me, nothing selected': [[map, 'Near me with nothing selected shows the areas']],
    'location off, whole city': [[map, 'with location off, the whole city is shown']],
    loading: [[map, 'loading says the map is loading until the areas arrive']],
    'nothing in this radius': [[map, 'nothing in this radius offers the next distance']],
    'error with retry': [[map, 'an error offers to try again']],
    'offline, saved areas': [[map, 'offline, the areas from this visit stay listed']],
  },
  'Task detail': {
    'with photos': [
      [detail, 'text comes first'],
      ['e2e/api/detail.spec.ts', 'another neighbor sees the task without its exact spot'],
    ],
    'without photos': [[detail, 'a task without photos shows no photo row']],
    'scrolled to the poster': [
      [detail, 'text comes first'],
      [user, 'shows only the public profile'],
    ],
    'photo viewer': [[detail, 'photos open in a viewer that names each one and returns focus']],
    "a photo can't load": [[detail, 'a photo that cannot load says so']],
    'how the fee works': [
      [detail, 'the fee sheet shows the API’s own numbers'],
      ['e2e/api/detail.spec.ts', 'with the API’s own fee'],
    ],
    'report this task': [[detail, 'Report this task from the menu explains where reports go']],
    loading: [[detail, 'loading shows a skeleton']],
    'offline, saved copy': [[detail, 'offline, the copy from this visit stays']],
    'error with retry': [[detail, 'an error offers to try again']],
    'no longer open (404)': [
      [detail, 'a 404 says the task is no longer open'],
      ['e2e/api/detail.spec.ts', 'once the poster cancels, the task says it is no longer open'],
    ],
    '429 with retry time': [[detail, 'a 429 counts down to the next try']],
  },
  'I can do this': {
    'can apply': [[bar, 'a complete profile can apply']],
    'tier 0, finish profile': [
      [bar, 'tier 0 finishes the profile first and comes back to the task'],
      ['e2e/api/task-bar.spec.ts', 'a new account finishes its profile from the task'],
    ],
    applied: [[bar, 'an application already sent leads to it']],
    withdrew: [[bar, 'a withdrawn application cannot be sent again']],
    'dropped out after pick': [[bar, 'a worker who dropped out after the pick is closed out']],
    'your own task': [
      [bar, 'the poster manages their own task'],
      ['e2e/api/task-bar.spec.ts', 'the poster sees their own task and manages it'],
    ],
    full: [[bar, 'closed or full reads the same until the API says which']],
    'closed by poster': [[bar, 'closed or full reads the same until the API says which']],
    'deadline passed': [[bar, 'a passed deadline takes no helpers']],
    'account suspended': [
      [bar, 'a suspended account can look but not apply'],
      ['e2e/api/task-bar.spec.ts', 'a suspended account can look but not apply'],
    ],
    offline: [[bar, 'offline, applying waits for a connection']],
  },
  'Public profile': {
    default: [
      [user, 'shows only the public profile and its reviews'],
      ['e2e/api/profile-public.spec.ts', 'a real profile shows only public fields'],
    ],
    loading: [[user, 'loading shows a skeleton']],
    'more reviews loading': [[user, 'more reviews follow the cursor']],
    'no reviews yet': [
      [user, 'no reviews yet says when they come'],
      ['e2e/api/profile-public.spec.ts', 'and no reviews yet'],
    ],
    'report this person': [[user, 'Report this person from the menu explains where reports go']],
    'offline, saved copy': [[user, 'offline, the copy from this visit stays with its time']],
    'error with retry': [[user, 'an error offers to try again']],
    'not available (404)': [
      [user, 'an unknown person is not available'],
      ['e2e/api/profile-public.spec.ts', 'an unknown person gets a real 404'],
    ],
  },
  'Post entry': {
    'checking your account': [[entry, 'checking your account shows until the fresh check answers']],
    'draft saved, continue or start new': [
      [entry, 'a saved draft offers to continue where it stopped'],
      [entry, 'starting a new task asks before the draft and its photos are deleted'],
    ],
    tier_too_low: [[blocked, '%s shows its screen and the way forward']],
    suspended: [
      [entryApi, 'account opening + sees its screen, not the form'],
      [blocked, 'suspended shows the reason; closed says so'],
    ],
    closed: [[blocked, 'suspended shows the reason; closed says so']],
    dormant_review: [
      [entryApi, 'account opening + sees its screen, not the form'],
      [blocked, '%s shows its screen and the way forward'],
    ],
    reverify_required: [
      [blocked, '%s shows its screen and the way forward'],
      [entryApi, 'a real tier-1 account stamped for re-verification still gets the form'],
    ],
    "couldn't check the account": [
      [entry, 'when the account cannot be checked, nothing opens until it can'],
    ],
    'offline, write now': [[entry, 'offline, the task can be written now and posted later']],
    '401, draft kept': [[entryApi, 'a real 401 while writing keeps the draft']],
  },
  'Step 1 What': {
    empty: [[what, 'Next with blanks names each missing field']],
    'filled with 2 photos': [
      [what, 'filled in, the counters follow and Next moves on'],
      [afterApi, 'a post with two photos stores both'],
    ],
    'Next with blanks': [[what, 'Next with blanks names each missing field and does not move on']],
    '422 field errors': [
      [what, 'errors from posting are shown on their fields'],
      [reviewApi, 'a 4-character title is a real 422 that comes back on step 1'],
    ],
    '422 CONTENT_BLOCKED': [
      [flow, 'blocked words bring the poster back to step 1 without naming the word'],
      [reviewApi, 'a blocked word is a real CONTENT_BLOCKED that does not name the word'],
    ],
    'wrong type or over 5 MB': [
      [what, 'the wrong type is refused before anything is sent'],
      ['src/lib/image/image.test.ts', 'refuses when even the lowest quality is over the API limit'],
      ['src/lib/image/image.test.ts', 'the limits match the API: 5 MB photos'],
    ],
    'four photos, the most': [[what, 'up to 4 photos']],
  },
  'Step 2 Where': {
    'before asking': [[where, 'nothing is asked until Use my location is tapped']],
    'browser asks': [[whereE2e, 'found within 40 m, and the exact spot never enters a URL']],
    'finding you': [[where, 'while finding, the wait is said out loud']],
    'found within 40 m': [
      [where, 'found within 40 m keeps the spot and opens the landmark and address'],
      [whereE2e, 'found within 40 m, and the exact spot never enters a URL'],
    ],
    'poor accuracy, use it anyway': [
      [where, 'poor accuracy warns and lets the poster use it anyway'],
      [whereE2e, 'poor accuracy offers Use it anyway'],
    ],
    'permission blocked': [[where, 'blocked explains how to allow it, and Try again asks again']],
    'location off': [
      [where, 'a browser without location reads as location off'],
      [whereE2e, 'location off in the phone (code 2) says so'],
    ],
    'took too long': [[whereE2e, 'no fix in time (code 3) says it took too long']],
    'outside the service area (422)': [
      [where, 'outside the service area comes back here from posting'],
      [reviewApi, 'a spot in Cebu is a real OUTSIDE_SERVICE_AREA back on step 2'],
    ],
  },
  'Step 3 When and points': {
    'fee from the quote': [
      [when, 'the fee box shows only what the quote returned'],
      [whenApi, 'a funded tier-1 account sees the real quote numbers in the fee box'],
    ],
    'date picker, past days off': [[when, 'the pickers allow 1 hour to 30 days from now']],
    'days after 30 days off': [
      [when, 'the pickers allow 1 hour to 30 days from now'],
      ['src/post/deadline.test.ts', 'a time under 1 hour or past 30 days is refused'],
    ],
    'time picker': [[when, 'changing the date keeps the time']],
    'less than 1 hour away': [[when, 'less than 1 hour away is refused before Review']],
    'fee loading': [[when, 'while the fee loads, the box is busy and shows no amounts']],
    'under the minimum (422)': [
      [when, 'under the lowest offer asks for no quote'],
      [reviewApi, 'an offer of 49 pts is a real 422 that comes back on step 3'],
    ],
    'over the tier limit': [
      [when, 'over the tier limit says the limit from the quote'],
      [whenApi, 'a tier-1 offer of 1,500 shows the real tier limit'],
    ],
    'not enough points': [
      [when, 'not enough points shows the shortfall and where to add it'],
      [whenApi, 'an unfunded account sees the shortfall from its real balance'],
    ],
    'too many fee checks (429)': [
      [when, 'too many fee checks counts down, then asks again'],
      [whenApi, 'request only: the 61st quote in a minute is a real 429'],
    ],
    'offline, no quote': [[when, 'offline, no quote is asked and the fee waits']],
    'photo proof off': [[when, 'photo proof is on by default and can be turned off']],
  },
  'Add points': {
    'cash-in open': [
      ['src/screens/wallet/AddPoints.test.tsx', 'with cash-in open, the shortfall is filled in'],
    ],
    'cash-in not open': [
      ['src/screens/wallet/AddPoints.test.tsx', 'with cash-in not open, it says so'],
    ],
  },
  'Review and posting': {
    review: [[review, 'every answer with Edit, the fee from the quote']],
    posting: [
      [review, 'Post sends the task once with an Idempotency-Key'],
      [review, 'a second tap while posting sends nothing more'],
    ],
    'still posting after 10 s': [
      [review, 'slow, then unconfirmed'],
      [reviewE2e, 'still posting at 10 s'],
    ],
    "couldn't confirm, try again": [
      [review, 'slow, then unconfirmed: Try again uses the same key and edits stay locked'],
      [review, 'nothing is retried by itself, even after five minutes'],
      [flow, 'an unconfirmed post reopened after a reload tries again with the same key'],
      [reviewE2e, 'unconfirmed at 30 s, then Try again with the same key'],
    ],
    'server error': [
      [
        review,
        'a server error may have gone through: edits stay locked and Try again keeps the key',
      ],
      [
        reviewE2e,
        'a server error may have gone through, edits stay locked, and Try again keeps the key',
      ],
    ],
    'balance changed (409)': [
      [review, 'a changed balance shows the real shortfall and both ways out'],
      [reviewApi, 'points spent elsewhere before posting give the real balance and shortfall'],
    ],
    '5 open tasks (409)': [
      [review, 'five open tasks points to My tasks'],
      [reviewApi, 'five open tasks already is a real LIMIT_REACHED'],
    ],
    'account review started (409)': [
      [flow, 'an account review started meanwhile shows its screen and keeps the draft'],
      [reviewApi, 'an account review started while writing shows its screen'],
    ],
    'suspended meanwhile (403)': [[reviewApi, 'a suspension while writing shows its screen']],
    'key reused with other values (409)': [
      [review, 'a key reused with other values gets a new key'],
      [reviewApi, 'request only: the same key with another title is a real IDEMPOTENCY_CONFLICT'],
      [flow, 'changing the task after a refusal makes a new key'],
    ],
    'too many posts this hour (429)': [
      [review, 'too many posts this hour counts down on the button'],
    ],
    offline: [
      [review, 'offline, nothing is sent'],
      [reviewE2e, 'offline, Post sends nothing'],
    ],
  },
  'After posting': {
    'photos sending': [[posted, 'the task is live and its photos go up one by one']],
    'photos added': [
      [posted, 'the task is live and its photos go up one by one'],
      [afterApi, 'a post with two photos stores both'],
    ],
    "a photo didn't upload, retry": [
      [posted, 'a photo that fails can be retried and is added once'],
      [posted, 'an upload whose answer was lost is not sent twice'],
      ['e2e/post-after.spec.ts', 'a photo whose answer was lost is checked against the task'],
    ],
    'held for review': [
      [posted, 'a task held for review says so'],
      [afterApi, 'a review word holds the post, and the screen says it is being checked'],
    ],
    'first post install sheet': [
      [posted, 'the install sheet is offered after the first post only'],
    ],
    'see my task, pin shown to you only': [
      [afterApi, 'only the poster gets the exact spot'],
      [detail, 'the poster sees the exact spot and landmark, marked as only for them'],
    ],
  },
  Drafts: {
    'closing keeps the draft': [
      [entry, 'closing keeps the draft and says how to come back'],
      ['e2e/post-draft.spec.ts', 'a reload keeps the draft, its photo included, on this phone'],
    ],
    'tap + again': [[entry, 'a saved draft offers to continue where it stopped']],
    'start new, discard confirm': [
      [entry, 'starting a new task asks before the draft and its photos are deleted'],
    ],
  },
  'Done when': {
    'each photo under 300 KB': [
      [done, 'done when: each photo upload part is under 300 KB'],
      ['e2e/image.spec.ts', 'a task photo of pure noise still comes out at most 300 KB'],
    ],
    'try again after a dropped connection holds the points once': [
      [done, 'done when: Try again posts once when ${lost}'],
    ],
    'try again when the post never arrived': [
      [done, 'done when: Try again posts once when ${lost}'],
    ],
  },
};

function tableStates() {
  const html = readFileSync('design/i5-plan.html', 'utf8');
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

test('every state in the U2/U3 coverage table maps to tests, and only to table states', () => {
  const mapped = Object.entries(covered).flatMap(([screen, states]) =>
    Object.keys(states).map((state) => `${screen} / ${state}`),
  );
  const table = tableStates();
  expect(table.length).toBeGreaterThan(120);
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
