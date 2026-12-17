import { readFileSync } from 'node:fs';
import { expect, test } from './support/test';

type Ref = [file: string, title: string];

// The states come from the coverage table in design/i6-plan.html; this maps each one to the tests that cover it.
const apply = 'src/screens/task/ApplyScreen.test.tsx';
const applySpec = 'e2e/api/apply.spec.ts';
const mine = 'src/screens/MyTasksScreen.test.tsx';
const mineSpec = 'e2e/api/my-tasks.spec.ts';
const application = 'src/screens/application/ApplicationScreen.test.tsx';
const applicationSpec = 'e2e/api/application.spec.ts';
const applicants = 'src/screens/applicants/ApplicantsScreen.test.tsx';
const applicantsSpec = 'e2e/api/applicants.spec.ts';
const poster = 'src/screens/application/PosterView.test.tsx';
const taskPage = 'src/screens/task/TaskScreen.test.tsx';
const work = 'src/screens/task/WorkView.test.tsx';
const workSpec = 'e2e/api/work-page.spec.ts';
const actions = 'src/screens/task/WorkActions.test.tsx';
const startProof = 'e2e/api/start-proof.spec.ts';
const checking = 'src/screens/task/Checking.test.tsx';
const cancel = 'src/screens/task/CancelWork.test.tsx';
const cancelSpec = 'e2e/api/cancel-work.spec.ts';
const chat = 'src/screens/chat/ChatScreen.test.tsx';
const chatSpec = 'e2e/api/chat.spec.ts';
const realtime = 'src/realtime/realtime.test.tsx';
const done = 'e2e/api/work-done.spec.ts';
const twoBrowsers = 'e2e/work-two-browsers.spec.ts';

const covered: Record<string, Record<string, Ref[]>> = {
  'I can do this': {
    'applying refused, 429 with retry time': [
      [
        applySpec,
        'request only: the 21st apply or withdrawal in an hour is a real 429 with a wait',
      ],
      [apply, 'a 429 counts down from Retry-After and keeps Send off'],
    ],
  },
  'Apply form': {
    default: [[apply, 'shows what the worker would receive and opens on the next full hour']],
    'empty note': [[apply, 'an empty note sends only the start']],
    'start opened at the next full hour': [
      [apply, 'shows what the worker would receive and opens on the next full hour'],
    ],
    'date picker': [
      [
        apply,
        'the date runs from today; the time starts at now today and stops before the deadline on its last day',
      ],
    ],
    'time picker on the deadline day': [
      [
        apply,
        'the date runs from today; the time starts at now today and stops before the deadline on its last day',
      ],
      [apply, 'a start at or after the deadline is caught before sending'],
    ],
    'time picker today': [
      [
        apply,
        'the date runs from today; the time starts at now today and stops before the deadline on its last day',
      ],
    ],
    '422 start time already passed': [
      [apply, 'a start that passed while the form was open is the API’s 422, read as too early'],
    ],
    '422 start time after the deadline': [
      [apply, 'a 422 on the start time shows the API’s rule on the field'],
      [
        applySpec,
        'the deadline moved before the chosen start: the real 422 shows on the start field',
      ],
    ],
    'location off': [
      [apply, 'with location off on the phone it says so, and still applies without a reading'],
    ],
    'location asking': [[apply, 'with location allowed the reading goes with the application']],
    'location blocked': [
      [apply, 'Show how far I am sends one reading; a blocked location still applies, without it'],
    ],
    '3 photos': [
      [
        apply,
        'sends the note, the start in +08:00 and up to 3 photos, then the task says it was sent',
      ],
      [
        applySpec,
        'done when: a real apply with 3 camera photos sends and stores each under 300 KB',
      ],
    ],
    'bad photo': [[apply, 'a file that is not a photo is refused before anything is sent']],
    sending: [[apply, 'while sending, the button says so and is busy']],
    sent: [
      [
        apply,
        'sends the note, the start in +08:00 and up to 3 photos, then the task says it was sent',
      ],
    ],
    '422 CONTENT_BLOCKED': [
      [apply, 'CONTENT_BLOCKED marks the note without naming the word'],
      [applySpec, 'a note with a blocked word is a real CONTENT_BLOCKED on the note'],
    ],
    '409 APPLICATIONS_CLOSED': [
      [apply, '%i %s %j'],
      [applySpec, 'closed by the poster meanwhile: the real APPLICATIONS_CLOSED says so'],
      [
        applySpec,
        'filled up meanwhile: the 15th applicant closes it and the real answer says full',
      ],
    ],
    '409 DEADLINE_PASSED': [
      [apply, '%i %s %j'],
      [applySpec, 'the deadline passed while the form was open: the real DEADLINE_PASSED'],
    ],
    '409 ALREADY_APPLIED': [
      [apply, 'ALREADY_APPLIED opens the application it names'],
      [
        applySpec,
        'applied from another phone meanwhile: the real ALREADY_APPLIED opens that application',
      ],
    ],
    '409 TASK_UNDER_REVIEW': [[apply, '%i %s %j']],
    '403 RELEASED_FROM_TASK': [
      [apply, '%i %s %j'],
      [applySpec, 'dropped out of this task: the real RELEASED_FROM_TASK'],
    ],
    '403 TIER_TOO_LOW': [
      [apply, '%i %s %j'],
      [applySpec, 'a tier-0 account gets the real TIER_TOO_LOW and is sent to finish its profile'],
    ],
    offline: [[apply, 'offline, the note is kept and Send waits for a connection']],
    '429': [
      [apply, 'a 429 counts down from Retry-After and keeps Send off'],
      [
        applySpec,
        'request only: the 21st apply or withdrawal in an hour is a real 429 with a wait',
      ],
    ],
    timeout: [
      [apply, 'a lost answer offers Try again, and an ALREADY_APPLIED then counts as sent'],
    ],
  },
  'My tasks': {
    loading: [[mine, 'loading shows a placeholder until the list arrives']],
    empty: [
      [mine, 'empty Open offers to post a task'],
      [mine, 'empty Applied points to Browse'],
    ],
    'posted active': [
      [mine, 'Active, Done and Cancelled each ask for their own group and show the status word'],
      [
        mineSpec,
        'the poster sees each of her real tasks under its own filter, with the API status',
      ],
    ],
    'posted closed': [
      [mine, 'Active, Done and Cancelled each ask for their own group and show the status word'],
    ],
    'applied active': [
      [
        mine,
        'Active lists jobs with their status, then waiting applications; a picked application is not listed twice',
      ],
      [mineSpec, 'the picked worker sees his job with its status, then his waiting application'],
    ],
    'applied closed': [[mine, 'Closed rows say why and do not open']],
    waiting: [
      [
        mine,
        'Active lists jobs with their status, then waiting applications; a picked application is not listed twice',
      ],
    ],
    picked: [
      [
        mine,
        'Active lists jobs with their status, then waiting applications; a picked application is not listed twice',
      ],
      [mineSpec, 'the picked worker sees his job with its status, then his waiting application'],
    ],
    'not picked': [
      [mine, 'Closed rows say why and do not open'],
      [mineSpec, 'someone not picked sees why on rows that do not open'],
    ],
    withdrawn: [[mine, 'Closed rows say why and do not open']],
    'task closed': [[mine, 'Closed rows say why and do not open']],
    'dropped out': [[mine, 'Closed rows say why and do not open']],
    'jobs with status badge': [
      [
        mine,
        'Active lists jobs with their status, then waiting applications; a picked application is not listed twice',
      ],
    ],
    'waiting count and pick-by chip': [
      [mine, 'Open shows the waiting count and the pick-by chip, from status=open'],
      [mine, 'inside the last 6 hours before the pick-by time the chip says how long is left'],
    ],
    'next page': [
      [mine, 'the next page comes from meta.next_cursor'],
      [mine, 'a later list waits until the one above has no more pages, so the order is kept'],
    ],
    error: [[mine, 'an error offers Try again']],
    offline: [[mine, 'offline, the rows from this visit stay with the time they were loaded']],
    '429': [[mine, 'a 429 shows the wait from Retry-After']],
  },
  'Your application': {
    waiting: [[application, 'shows the task, what was sent, the questions and how many are left']],
    'picked, opens the job': [
      [
        application,
        'picked: questions close, the task opens, and Drop out names the standing cost',
      ],
      [
        applicationSpec,
        'done when: a real pick turns the waiting page to “You’re picked” within 20 s',
      ],
    ],
    'not picked': [[application, '%s reads “%s”, with no actions']],
    closed: [[application, '%s reads “%s”, with no actions']],
    'questions 0 to 3 each side': [
      [application, 'shows the task, what was sent, the questions and how many are left'],
      [application, 'a question is sent and joins the thread with the new count'],
      [application, 'LIMIT_REACHED re-reads the counts and closes the box'],
      [applicationSpec, 'a real question goes both ways and counts down what is left'],
    ],
    'withdraw dialog': [
      [application, 'Withdraw asks first, then the API’s 204 shows the toast'],
      [applicationSpec, 'a real withdraw ends the application'],
    ],
    'withdraw 409, picked meanwhile': [
      [application, 'a withdraw that meets a pick opens the task instead'],
    ],
    'drop-out dialog with reason': [
      [
        application,
        'picked: questions close, the task opens, and Drop out names the standing cost',
      ],
      [applicationSpec, 'a real drop-out before the start gives the task back'],
    ],
    'drop-out 409, already started': [
      [application, 'a drop-out after the start meets the API’s 409 and says why'],
      [applicationSpec, 'done when: a drop-out after the start is refused with the API’s 409'],
    ],
    offline: [
      [application, 'offline, the copy from this visit stays and withdrawing and questions wait'],
    ],
    '429': [[application, 'a 429 on a question counts down from Retry-After']],
  },
  'Applicants (poster)': {
    loading: [[applicants, 'loading says so until the list arrives']],
    'no applicants': [[applicants, 'no applicants yet']],
    'list in API order': [
      [
        applicants,
        'keeps the order the API sends and never shows standing, even when a field slips through',
      ],
      [
        applicants,
        'a card shows trust, experience in the category, distance band, start, note and questions',
      ],
      [
        applicantsSpec,
        'the poster sees the real applicants, stars one, and the star survives a reload',
      ],
    ],
    sorted: [[applicantsSpec, 'a real sort reaches the API and the list comes back from it']],
    filtered: [
      [
        applicants,
        'the sheet sends sort, verified_only and min_rating, and each filter shows as a removable chip',
      ],
    ],
    'filtered empty': [[applicants, 'filters that match no one offer to clear them']],
    'starred only': [[applicants, 'Starred only shows the starred, on the phone']],
    full: [[applicants, 'full reads the count against 15']],
    'closed by you': [
      [applicants, 'closed by the poster says so'],
      [applicantsSpec, 'Close applications closes them on the API'],
    ],
    reopened: [[applicants, 'a reopened task tells the poster to pick again']],
    'pick-by warning, last 6 h': [
      [
        applicants,
        'inside the last 6 hours before the pick-by time the chip says how long is left',
      ],
    ],
    error: [[applicants, 'an error offers Try again, which asks once more']],
    offline: [
      [applicants, 'offline, the list from this visit stays and the menu waits for a connection'],
    ],
    '429': [[applicants, 'a 429 counts down and holds further decisions']],
    '403/404': [
      [applicants, 'someone who is not the poster is sent to the task'],
      [applicants, 'a removed task says so'],
    ],
  },
  'Sort and filter sheet': {
    default: [
      [
        applicants,
        'the sheet sends sort, verified_only and min_rating, and each filter shows as a removable chip',
      ],
    ],
    'a sort chosen': [
      [
        applicants,
        'the sheet sends sort, verified_only and min_rating, and each filter shows as a removable chip',
      ],
      [applicantsSpec, 'a real sort reaches the API and the list comes back from it'],
    ],
    'filters on with removable chips': [
      [
        applicants,
        'the sheet sends sort, verified_only and min_rating, and each filter shows as a removable chip',
      ],
    ],
    'show N': [
      [
        applicants,
        'the sheet sends sort, verified_only and min_rating, and each filter shows as a removable chip',
      ],
    ],
  },
  'Applicant detail': {
    default: [
      [
        poster,
        'shows trust, experience, distance band, start, the full note, the questions and a profile link',
      ],
    ],
    starred: [[poster, 'a star is saved and its count limit comes from the API']],
    'star limit 409': [
      [poster, 'a star is saved and its count limit comes from the API'],
      [applicants, 'a sixth star meets the API’s LIMIT_REACHED and says why'],
    ],
    'photo viewer': [
      [
        poster,
        'past-work photos open, and an expired link reloads the application at most once a minute',
      ],
    ],
    'photo link expired': [
      [
        poster,
        'past-work photos open, and an expired link reloads the application at most once a minute',
      ],
    ],
    'questions thread': [
      [
        poster,
        'shows trust, experience, distance band, start, the full note, the questions and a profile link',
      ],
    ],
    'masked text': [[poster, 'masked text shows as the API sent it']],
    'limit reached': [[poster, 'the third question used closes the box']],
    'closed after pick': [[poster, 'a worker already picked closes the questions and the pick']],
    '422': [[poster, 'a 422 CONTENT_BLOCKED marks the question without naming the word']],
    '429': [[poster, 'a 429 counts down from Retry-After']],
    'profile link': [
      [
        poster,
        'shows trust, experience, distance band, start, the full note, the questions and a profile link',
      ],
    ],
  },
  'Pick sheet': {
    default: [
      [
        poster,
        'the sheet says what happens to the pin, the others and the API’s amounts, then opens the task',
      ],
    ],
    picking: [[poster, 'while picking, the sheet stays open and its buttons wait']],
    '409 APPLICATION_NOT_PENDING': [[poster, 'a 409 %s reads “%s”']],
    '409 WORKER_UNAVAILABLE': [[poster, 'a 409 %s reads “%s”']],
    '409 DEADLINE_PASSED': [[poster, 'a 409 %s reads “%s”']],
    '409 TASK_UNDER_REVIEW': [[poster, 'a 409 %s reads “%s”']],
    '409 INVALID_TRANSITION': [[poster, 'a 409 %s reads “%s”']],
    offline: [[poster, 'offline, Pick waits for a connection']],
    '429': [[poster, 'a 429 keeps the sheet open with the countdown and Pick off']],
    'success, opens the task page': [
      [
        poster,
        'the sheet says what happens to the pin, the others and the API’s amounts, then opens the task',
      ],
      [
        applicantsSpec,
        'done when: a real pick assigns the task and the other applicant reads “Not picked”',
      ],
    ],
  },
  'Close or cancel': {
    'close dialog': [[applicants, 'Close applications asks first, then the API closes them']],
    closed: [
      [applicants, 'Close applications asks first, then the API closes them'],
      [applicantsSpec, 'Close applications closes them on the API'],
    ],
    'cancel dialog with refund': [
      [
        applicants,
        'Cancel task warns about standing while people wait, then lands on the cancelled list',
      ],
    ],
    'cancelled, back to My tasks': [
      [
        applicants,
        'Cancel task warns about standing while people wait, then lands on the cancelled list',
      ],
      [applicantsSpec, 'Cancel task refunds the held points and tells the applicant'],
    ],
    '409 INVALID_TRANSITION': [
      [applicants, 'a cancel that meets a pick from another device opens the task instead'],
    ],
    offline: [
      [applicants, 'offline, the list from this visit stays and the menu waits for a connection'],
    ],
    '429': [[applicants, 'a 429 counts down and holds further decisions']],
  },
  'Task page (worker)': {
    assigned: [
      [
        work,
        'assigned: the step bar, what they receive, who posted, and the exact spot with directions',
      ],
    ],
    'in progress': [
      [actions, 'sends the before photos and one check-in, then the page reads Started'],
    ],
    'photos sent': [[work, 'proof sent: their report, and nothing to do']],
    completed: [[work, 'completed by the poster: what was received and the card to rate Ana']],
    cancelled: [[work, 'cancelled: no pin, and a way to find another task']],
    disputed: [
      [work, 'disputed: the worker is told, with the due time, Ana’s side and Give your side'],
    ],
    'exact spot shown': [
      [
        work,
        'assigned: the step bar, what they receive, who posted, and the exact spot with directions',
      ],
      [
        workSpec,
        'done when: the picked worker sees the exact spot with directions, and no app URL carries it',
      ],
    ],
    'exact spot hidden': [
      [
        work,
        'once the API stops sending the pin, only the area shows and nothing hints at the spot',
      ],
      [workSpec, 'done when: once the API hides the spot, the worker’s page says so'],
    ],
    'cancel request from the poster': [[cancel, 'the worker keeps the task']],
    'your cancel request pending': [
      [cancel, 'my pending request says when I asked, what happens next, and offers Withdraw'],
    ],
    cooldown: [
      [cancel, 'during my cooldown Ask is off and the time is shown'],
      [cancelSpec, 'done when: a real decline sets the 12 h cooldown shown on the asker’s page'],
    ],
    loading: [[taskPage, 'loading shows a skeleton']],
    error: [[taskPage, 'an error offers to try again']],
    'offline, last copy': [
      [taskPage, 'offline, the copy from this visit stays with the time it was saved'],
    ],
    '404 released': [
      [taskPage, 'a 404 says the task is no longer open'],
      [workSpec, 'done when: a third person’s page and API answer have no location'],
    ],
    '429': [[taskPage, 'a 429 counts down to the next try']],
  },
  'Task page (poster)': {
    assigned: [
      [
        work,
        'assigned: held points, the worker, own pin without directions, and when a no-start cancel opens',
      ],
      [workSpec, 'done when: the poster sees the same spot, without directions'],
    ],
    'in progress': [
      [work, 'in progress: when it started, the check-in distance and a far check-in flagged'],
    ],
    'photos sent': [
      [
        work,
        'proof sent: Ben’s report with photos; an expired photo link reloads the task at most once a minute',
      ],
    ],
    completed: [
      [work, 'completed automatically says why and what Ben received'],
      [
        checking,
        'the sheet shows held, fee and what Ben receives from the API, and a confirm pays once',
      ],
    ],
    cancelled: [[work, 'cancelled: the refund in the poster’s own words']],
    disputed: [
      [
        work,
        'disputed: the poster sees the problem is reported, until when Ben can answer, and nothing to confirm',
      ],
    ],
    'check-in distance': [
      [work, 'a near check-in reads in metres, unflagged'],
      [workSpec, 'the poster sees the real start and its check-in distance'],
    ],
    'check-in flagged': [
      [work, 'in progress: when it started, the check-in distance and a far check-in flagged'],
    ],
    'work block': [
      [
        work,
        'proof sent: Ben’s report with photos; an expired photo link reloads the task at most once a minute',
      ],
    ],
    countdown: [[checking, 'shows the exact time and the time left, in the normal colours']],
    'countdown last 2 h': [[checking, 'turns amber in the last 2 hours']],
    'cancel without the worker off until allowed': [
      [cancel, 'before the no-start time the item is off and says from when'],
    ],
    loading: [[taskPage, 'loading shows a skeleton']],
    error: [[taskPage, 'an error offers to try again']],
    offline: [[taskPage, 'offline, the copy from this visit stays with the time it was saved']],
    '429': [[taskPage, 'a 429 counts down to the next try']],
  },
  'Start sheet': {
    default: [[actions, 'sends the before photos and one check-in, then the page reads Started']],
    'before photos 0 to 4': [
      [
        actions,
        'with location blocked it still starts, without a reading, and says the poster will see that',
      ],
      [actions, 'up to 4 before photos, then the picker says it is full'],
    ],
    'photo over 5 MB or wrong type': [
      [actions, 'a file that is not a photo is refused in the sheet'],
    ],
    'location asked': [
      [actions, 'sends the before photos and one check-in, then the page reads Started'],
    ],
    'location denied': [
      [
        actions,
        'with location blocked it still starts, without a reading, and says the poster will see that',
      ],
    ],
    'location timeout': [[actions, 'a location that times out still starts, without a reading']],
    starting: [[actions, 'while starting, the button shows the upload and the sheet stays open']],
    started: [
      [actions, 'sends the before photos and one check-in, then the page reads Started'],
      [
        startProof,
        'done when: a real start and proof go through the UI, every file part under 300 KB',
      ],
    ],
    '409 INVALID_TRANSITION, cancelled meanwhile': [
      [actions, 'a cancel that landed first is said in plain words'],
      [actions, 'any other 409 reloads and says something changed'],
      [startProof, 'done when: a start after the poster cancelled meets the real 409'],
    ],
    '422': [[actions, 'a 422 on a photo asks for another']],
    offline: [[actions, 'offline, Start waits for a connection']],
    '429': [[actions, 'a 429 counts down in the sheet with Start off']],
  },
  'Send photos of the work': {
    default: [
      [
        actions,
        'required photos hold Send until one is added; it sends photos, note and a check-in',
      ],
    ],
    'required photos': [
      [
        actions,
        'required photos hold Send until one is added; it sends photos, note and a check-in',
      ],
    ],
    'optional photos': [[actions, 'optional photos let an empty report go']],
    'note counter': [
      [
        actions,
        'required photos hold Send until one is added; it sends photos, note and a check-in',
      ],
    ],
    'sending with progress': [
      [actions, 'while sending, a progress bar shows and the button says how far'],
    ],
    'failed, try again': [
      [actions, 'a dropped signal keeps photos and note; Try again sends them again'],
      [
        startProof,
        'done when: a lost proof answer then Try again keeps two after-photos, not four',
      ],
    ],
    '422 photos': [[actions, 'a 422 on a photo asks for another']],
    '422 CONTENT_BLOCKED': [[actions, 'CONTENT_BLOCKED marks the note']],
    '409 INVALID_TRANSITION': [[actions, 'a 409 says the task moved on and leads back to it']],
    sent: [
      [
        actions,
        'required photos hold Send until one is added; it sends photos, note and a check-in',
      ],
      [
        startProof,
        'done when: a real start and proof go through the UI, every file part under 300 KB',
      ],
    ],
    offline: [[actions, 'offline, the photos are kept and Send waits for signal']],
    '429': [[actions, 'a 429 counts down with Send off']],
  },
  'Confirm sheet': {
    'default with money': [
      [
        checking,
        'the sheet shows held, fee and what Ben receives from the API, and a confirm pays once',
      ],
    ],
    confirming: [[checking, 'while confirming, the sheet stays open and its buttons wait']],
    completed: [
      [
        checking,
        'the sheet shows held, fee and what Ben receives from the API, and a confirm pays once',
      ],
      [
        startProof,
        'done when: a real confirm pays once, the ledger group sums to 0, and a second confirm answers the completed task',
      ],
    ],
    'already completed (200)': [
      [checking, 'already paid automatically: the 200 says so, nothing more'],
      [
        startProof,
        'done when: a real confirm pays once, the ledger group sums to 0, and a second confirm answers the completed task',
      ],
    ],
    '409 INVALID_TRANSITION, disputed': [
      [checking, 'a 409 while a problem report is open says the task is on hold'],
    ],
    offline: [[checking, 'offline, confirming waits for a connection']],
    '429': [[checking, 'a 429 keeps the sheet open with the countdown']],
  },
  'Not quite done': {
    'default with the auto-release time': [
      [checking, 'points to the chat and says the clock keeps running'],
    ],
    'to chat': [[checking, 'points to the chat and says the clock keeps running']],
    'to report a problem': [[checking, 'points to the chat and says the clock keeps running']],
  },
  'Cancel by agreement': {
    'ask dialog, poster wording': [
      [cancel, 'the poster’s ask names the refund and the standing cost, then waits for Ben'],
    ],
    'ask dialog, worker wording': [
      [
        cancel,
        'the worker’s ask says nothing changes for their standing and never mentions the poster’s',
      ],
    ],
    'pending, asker': [
      [cancel, 'the poster’s ask names the refund and the standing cost, then waits for Ben'],
    ],
    'banner, other side': [
      [cancel, 'the poster sees Ben’s request with its standing cost, and agrees'],
      [cancelSpec, 'done when: a real ask by the poster and the worker’s agree cancel and refund'],
    ],
    'agree dialog': [[cancel, 'the poster sees Ben’s request with its standing cost, and agrees']],
    keep: [[cancel, 'the worker keeps the task']],
    withdraw: [[cancel, 'withdrawing my request']],
    cooldown: [
      [cancel, 'during my cooldown Ask is off and the time is shown'],
      [cancelSpec, 'done when: a real decline sets the 12 h cooldown shown on the asker’s page'],
    ],
    '409 CANCEL_REQUEST_PENDING': [[cancel, 'a 409 %s says why']],
    '409 CANCEL_REQUEST_COOLDOWN': [[cancel, 'a 409 %s says why']],
    '409 INVALID_TRANSITION': [
      [cancel, 'a 409 because the work started says a started task can’t be cancelled'],
      [cancel, 'a request that is gone reloads and says so'],
    ],
    'no-start cancel dialog': [
      [cancel, 'after it, the dialog says nobody’s standing changes, and the API cancels'],
      [cancelSpec, 'done when: the no-start cancel is refused before its time and allowed after'],
    ],
    '409 CANCEL_NEEDS_AGREEMENT': [
      [cancel, 'the API’s CANCEL_NEEDS_AGREEMENT shows its time'],
      [cancelSpec, 'done when: the no-start cancel is refused before its time and allowed after'],
    ],
    cancelled: [
      [cancel, 'the poster sees Ben’s request with its standing cost, and agrees'],
      [cancelSpec, 'done when: a real ask by the poster and the worker’s agree cancel and refund'],
    ],
    '429': [[cancel, 'a 429 counts down, and the answer buttons wait']],
  },
  Chat: {
    loading: [[chat, 'loading says so until the thread arrives']],
    empty: [[chat, 'empty: say hello']],
    'thread with system lines': [
      [chat, 'reads oldest to newest with system lines, a New divider and the read marker moved'],
    ],
    'New divider': [
      [chat, 'reads oldest to newest with system lines, a New divider and the read marker moved'],
      [chatSpec, 'done when: opening the chat moves the real read marker to 0'],
    ],
    'older page': [[chat, 'older messages load from next_cursor and go above']],
    'photo sending': [[chat, 'a photo shows its upload, then the server’s image']],
    'photo sent': [[chat, 'a photo shows its upload, then the server’s image']],
    'photo link expired': [[chat, 'an expired photo link reads the thread again once']],
    'photo removed': [[chat, 'a removed image says so']],
    'masked text': [
      [chat, 'reads oldest to newest with system lines, a New divider and the read marker moved'],
    ],
    live: [
      [chat, 'live: no polling'],
      [twoBrowsers, 'two phones follow start and proof, with the chat live both ways'],
    ],
    reconnecting: [
      [chat, 'reconnecting says new messages may be late'],
      [realtime, 'a dropped socket reads reconnecting for 30 s, then polling'],
    ],
    polling: [
      [chat, 'without the socket the thread is read every 15 s'],
      [realtime, 'a party polls every 15 s only while the channel is not live'],
    ],
    'unsent, retry': [
      [chat, 'a lost answer that never landed offers Tap to retry, which sends it again'],
      [chat, 'a lost answer whose message did land is not offered again (no key, gap N3)'],
      [chatSpec, 'done when: a lost send answer does not make a second message'],
    ],
    'offline queue': [[chat, 'offline, messages wait and go out in order on reconnect']],
    '422 CONTENT_BLOCKED': [
      [chat, 'CONTENT_BLOCKED marks the message, and Edit puts the text back'],
    ],
    '429 texts': [
      [chat, 'a text 429 counts down and holds Send'],
      [chatSpec, 'done when: the real 31st text in a minute shows the text limit'],
    ],
    '429 photos': [
      [chat, 'a photo 429 says text still works'],
      [
        chatSpec,
        'done when: the real 21st photo in an hour shows the photo limit, and text still works',
      ],
    ],
    'open until locked_at': [
      [chat, 'before locked_at it says until when'],
      [chat, 'after locked_at it is read only'],
    ],
    '409 CHAT_LOCKED': [[chat, 'CHAT_LOCKED closes sending and keeps reading']],
    '403 ACCOUNT_SUSPENDED': [[chat, 'a suspended account can read but not send']],
    '403/404 released': [[chat, 'a released worker is told the chat closed']],
  },
  'Done when': {
    'apply, pick, start and proof in two browsers': [
      [
        done,
        'done when: apply → pick → start → proof on two browsers, chat live both ways, a third person kept out',
      ],
      [twoBrowsers, 'two phones follow start and proof, with the chat live both ways'],
    ],
    'chat live both ways': [
      [
        done,
        'done when: apply → pick → start → proof on two browsers, chat live both ways, a third person kept out',
      ],
      [twoBrowsers, 'two phones follow start and proof, with the chat live both ways'],
    ],
    "a third person can't join the chat": [
      [
        done,
        'done when: apply → pick → start → proof on two browsers, chat live both ways, a third person kept out',
      ],
      ['e2e/api/realtime.spec.ts', 'request only: someone else is refused with 403'],
    ],
    'proof try again keeps the photos once': [
      [
        startProof,
        'done when: a lost proof answer then Try again keeps two after-photos, not four',
      ],
    ],
  },
};

function tableStates() {
  const html = readFileSync('design/i6-plan.html', 'utf8');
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

const files = [
  ...new Set(
    Object.values(covered).flatMap((states) =>
      Object.values(states)
        .flat()
        .map(([file]) => file),
    ),
  ),
];

test('every state in the U4/U5 coverage table maps to tests, and only to table states', () => {
  const mapped = Object.entries(covered).flatMap(([screen, states]) =>
    Object.keys(states).map((state) => `${screen} / ${state}`),
  );
  const table = tableStates();
  expect(table.length).toBeGreaterThan(200);
  expect(table.filter((state) => !mapped.includes(state))).toEqual([]);
  expect(mapped.filter((state) => !table.includes(state))).toEqual([]);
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
