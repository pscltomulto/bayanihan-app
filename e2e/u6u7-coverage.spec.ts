import { readFileSync } from 'node:fs';
import { expect, test } from './support/test';

type Ref = [file: string, title: string];

// The states come from the coverage table in design/i7-plan.html; this maps each one to the tests that cover it.
const rating = 'src/screens/task/Rating.test.tsx';
const ratingsSpec = 'e2e/api/ratings.spec.ts';
const taskPage = 'src/screens/task/TaskScreen.test.tsx';
const checking = 'src/screens/task/Checking.test.tsx';
const cancel = 'src/screens/task/CancelWork.test.tsx';
const work = 'src/screens/task/WorkView.test.tsx';
const user = 'src/screens/user/UserScreen.test.tsx';
const report = 'src/screens/trust/Report.test.tsx';
const reportsSpec = 'e2e/api/reports.spec.ts';
const problem = 'src/screens/trust/ProblemScreen.test.tsx';
const problemSpec = 'e2e/api/problem.spec.ts';
const dispute = 'src/screens/trust/Dispute.test.tsx';
const disputesSpec = 'e2e/api/disputes.spec.ts';
const wallet = 'src/screens/wallet/WalletScreen.test.tsx';
const walletSpec = 'e2e/api/wallet-home.spec.ts';
const addPoints = 'src/screens/wallet/AddPoints.test.tsx';
const cashIn = 'src/screens/wallet/CashIn.test.tsx';
const cashInSpec = 'e2e/api/cash-in.spec.ts';
const attempts = 'src/wallet/attempts.test.ts';
const cashOut = 'src/screens/wallet/CashOut.test.tsx';
const cashOutSpec = 'e2e/api/cash-out.spec.ts';
const payout = 'src/screens/wallet/PayoutAccounts.test.tsx';
const payoutSpec = 'e2e/api/payout-accounts.spec.ts';
const done = 'e2e/api/trust-wallet-done.spec.ts';
const stubbed = 'e2e/trust-wallet.spec.ts';

const decided = 'decided %s, seen by the %s';
const lostCashOut =
  'a lost answer is unconfirmed: Check again, after a reload, sends the same key and body';
const cashOutRefusal = 'refusal %# has its own screen';
const cashInRefusal = 'a refusal is said on the form and the window is closed: %#';
const cashInScreen = 'a 403 or 503 refusal has its own screen: %#';
const cashInCard = '%s %s stays as a card with a way to start again';
const gate = 'gate %s: one fix card with the button that fixes it';
const timeline = '%s: a timeline in plain words';
const payoutRefusal = 'a %# refusal shows the screen that fixes it';

const covered: Record<string, Record<string, Ref[]>> = {
  'Task page: rating card': {
    'can rate': [[rating, 'the card says until when, and when Ben sees the stars']],
    'mine hidden': [
      [rating, 'the sheet: send waits for a star, then sends the stars and comment once'],
    ],
    'theirs visible': [[rating, 'theirs shows after 7 days while I can still rate']],
    'both visible': [
      [rating, 'both rated: both visible'],
      [
        ratingsSpec,
        'confirm, rate from the success screen, then Ben rates: both visible, a repeat is ALREADY_RATED',
      ],
    ],
    'window closed': [
      [rating, 'closed without a rating says so, with no button'],
      [
        ratingsSpec,
        'after 15 days the card says rating closed, and a late rating is RATING_CLOSED',
      ],
    ],
    'refunded, no card': [
      [rating, 'no rating block (a refund decided the task): no card'],
      [ratingsSpec, 'a task the team refunded after a dispute has no rating card'],
    ],
    loading: [[taskPage, 'loading shows a skeleton']],
    error: [[taskPage, 'an error offers to try again']],
    offline: [
      [taskPage, 'offline, the copy from this visit stays with the time it was saved'],
      [rating, 'offline: the rating waits in the sheet'],
    ],
    '429': [[taskPage, 'a 429 counts down to the next try']],
  },
  'Success screen with stars': {
    'after confirm': [
      [
        checking,
        'the sheet shows held, fee and what Ben receives from the API, and a confirm pays once',
      ],
      [
        stubbed,
        'confirm, then the stars on the success screen send one rating that shows as Hidden',
      ],
    ],
    'stars open the sheet': [
      [rating, 'a tap on a star opens the rating sheet with that star chosen'],
      [rating, 'Back to your task closes it'],
    ],
  },
  'Rating sheet': {
    empty: [[rating, 'the sheet: send waits for a star, then sends the stars and comment once']],
    'stars chosen': [
      [rating, 'the sheet: send waits for a star, then sends the stars and comment once'],
    ],
    'comment counter': [
      [rating, 'the sheet: send waits for a star, then sends the stars and comment once'],
    ],
    sending: [[rating, 'while sending, the button says so and waits']],
    'sent, hidden': [
      [rating, 'the sheet: send waits for a star, then sends the stars and comment once'],
    ],
    '409 ALREADY_RATED': [
      [rating, 'a final refusal says why and offers Close: %#'],
      [
        ratingsSpec,
        'confirm, rate from the success screen, then Ben rates: both visible, a repeat is ALREADY_RATED',
      ],
    ],
    '409 RATING_CLOSED': [
      [rating, 'a final refusal says why and offers Close: %#'],
      [
        ratingsSpec,
        'after 15 days the card says rating closed, and a late rating is RATING_CLOSED',
      ],
    ],
    '409 INVALID_TRANSITION': [[rating, 'a %s refusal says why, with only Close']],
    '422 CONTENT_BLOCKED': [
      [rating, 'blocked words keep the comment and mark it'],
      [ratingsSpec, 'a comment with a blocked word is the real CONTENT_BLOCKED on the comment'],
    ],
    '422 stars': [[rating, 'a 422 on the stars shows the API’s words and keeps the sheet open']],
    '403 ACCOUNT_SUSPENDED': [[rating, 'a %s refusal says why, with only Close']],
    offline: [[rating, 'offline: the rating waits in the sheet']],
    '429': [[rating, 'a 429 counts down and keeps the stars and comment']],
  },
  'Profile reviews': {
    list: [[user, 'shows only the public profile and its reviews, each with the side it was for']],
    'more loading': [[user, 'more reviews follow the cursor']],
    empty: [[user, 'no reviews yet says when they come']],
    '422 bad cursor': [
      [user, 'a 422 on the next cursor: Try again starts the reviews over without it'],
    ],
    '429': [[user, 'a 429 on the reviews counts down, then offers Try again']],
    '⋯ opens the report sheet': [
      [report, 'a review’s ⋯ reports the review; none on your own profile or reviews you wrote'],
    ],
  },
  'Not quite done and ⋯ (poster)': {
    'with the deadline': [
      [problem, 'Not quite done? offers Report a problem with the deadline'],
      [
        problemSpec,
        'a real dispute opened through Not quite done?, with 2 photos each under 300 KB',
      ],
    ],
    'hidden after the release time': [
      [problem, 'after the release time, neither Not quite done? nor ⋯ offers it'],
      [
        problemSpec,
        'after the release time: the entries are gone and the API says DISPUTE_WINDOW_CLOSED; the worker is refused',
      ],
    ],
    assigned: [[problem, 'poster ⋯ while %s offers %s']],
    'in progress': [[problem, 'poster ⋯ while %s offers %s']],
  },
  'Report a problem form': {
    default: [
      [
        problem,
        'default: reasons, counter, what happens next, and nothing sent without a reason and 10 characters',
      ],
    ],
    'reason chosen': [
      [
        problem,
        'opened (201): one multipart POST with the reason, statement and photos, then the task page',
      ],
    ],
    'statement counter': [
      [
        problem,
        'default: reasons, counter, what happens next, and nothing sent without a reason and 10 characters',
      ],
    ],
    'photos 0 to 4': [[problem, 'photos: up to 4, and a file too big or not a photo is refused']],
    'file too big or wrong type': [
      [problem, 'photos: up to 4, and a file too big or not a photo is refused'],
    ],
    'sending with progress': [[problem, 'sending shows the progress and says Try again is safe']],
    'failed, try again': [
      [problem, 'a lost answer: Try again reads the task first and opens nothing twice'],
      [problemSpec, 'a lost answer, then Try again: one dispute for the task'],
    ],
    'opened (201)': [
      [
        problem,
        'opened (201): one multipart POST with the reason, statement and photos, then the task page',
      ],
      [
        problemSpec,
        'a real dispute opened through Not quite done?, with 2 photos each under 300 KB',
      ],
    ],
    'repeat (200)': [
      [
        problem,
        'a lost answer with nothing opened: Try again sends the same report, and the repeat (200) is fine',
      ],
    ],
    '409 INVALID_TRANSITION': [
      [problem, 'a final refusal (%#) says why and leads back'],
      [problem, 'opened from a task that is no longer reportable says so'],
    ],
    '409 DISPUTE_WINDOW_CLOSED': [
      [problem, 'a final refusal (%#) says why and leads back'],
      [
        problemSpec,
        'after the release time: the entries are gone and the API says DISPUTE_WINDOW_CLOSED; the worker is refused',
      ],
    ],
    '422': [[problem, '422: blocked words and field errors stay on the form']],
    '403': [
      [problem, 'a final refusal (%#) says why and leads back'],
      [
        problemSpec,
        'after the release time: the entries are gone and the API says DISPUTE_WINDOW_CLOSED; the worker is refused',
      ],
    ],
    offline: [[problem, 'offline: the text is kept and the button waits']],
    '429': [[problem, '429: a countdown, and nothing was reported yet']],
  },
  'Task page: disputed': {
    'poster, waiting for Ben': [
      [
        work,
        'disputed: the poster sees the problem is reported, until when Ben can answer, and nothing to confirm',
      ],
    ],
    'poster, Ben answered': [
      [dispute, 'poster: Ben answered, so the team decides by …'],
      [
        disputesSpec,
        'release: Ben gives his side through the UI, the decision refreshes Ana’s open page live, both read it',
      ],
    ],
    'worker banner and countdown': [
      [work, 'disputed: the worker is told, with the due time, Ana’s side and Give your side'],
    ],
    'worker countdown last 2 h': [[dispute, 'worker: the last 2 hours are marked']],
    'worker overdue, still accepted': [
      [dispute, 'worker: overdue, and still accepted until the decision'],
    ],
  },
  'Give your side': {
    "Ana's side shown": [
      [dispute, 'Ana’s side, the counter, photos, and one POST; then the dispute page'],
    ],
    'statement counter': [
      [dispute, 'Ana’s side, the counter, photos, and one POST; then the dispute page'],
      [dispute, 'fewer than 10 characters is stopped before sending'],
    ],
    photos: [[dispute, 'Ana’s side, the counter, photos, and one POST; then the dispute page']],
    sending: [[dispute, 'sending: the progress shows and nothing can be sent twice']],
    sent: [
      [dispute, 'Ana’s side, the counter, photos, and one POST; then the dispute page'],
      [
        disputesSpec,
        'release: Ben gives his side through the UI, the decision refreshes Ana’s open page live, both read it',
      ],
    ],
    '409 STATEMENT_ALREADY_GIVEN': [
      [dispute, '409 %s ends the form and leads to the dispute'],
      [
        disputesSpec,
        'release: Ben gives his side through the UI, the decision refreshes Ana’s open page live, both read it',
      ],
    ],
    '409 DISPUTE_RESOLVED': [[dispute, '409 %s ends the form and leads to the dispute']],
    '422': [[dispute, '422 blocked words keep the text']],
    offline: [[dispute, 'offline keeps the text; 429 says the text is kept']],
    '429': [[dispute, 'offline keeps the text; 429 says the text is kept']],
  },
  'Dispute page': {
    'awaiting response': [
      [dispute, 'poster, awaiting Ben: steps, due time, both sides, and Add photos · 3 left'],
    ],
    open: [
      [dispute, 'worker, both sides in: the decision is now, and Add photos counts what is left'],
    ],
    'decided, paid to the worker': [
      [dispute, decided],
      [
        disputesSpec,
        'release: Ben gives his side through the UI, the decision refreshes Ana’s open page live, both read it',
      ],
    ],
    'decided, refunded to the poster': [
      [dispute, decided],
      [dispute, 'after a refund: the poster reads it, with no rating card'],
      [
        disputesSpec,
        'refund: both sides read the refund; the poster’s task page says so, with no rating card',
      ],
    ],
    'decided, split': [
      [dispute, decided],
      [dispute, 'after a split: the worker reads it and finds the decision'],
      [disputesSpec, 'split: photos up to the cap, then the real 422; both sides read the split'],
    ],
    'photos loading': [
      [
        dispute,
        'photos loading: each tile keeps its place and size on a grey square until the image arrives',
      ],
    ],
    'photo link expired': [
      [dispute, 'an expired photo link re-reads the dispute once and offers Tap to reload'],
    ],
    'add photos with the count left': [
      [
        dispute,
        'adding photos: one POST, the answer replaces the page, and a 422 shows the API’s words',
      ],
      [dispute, 'worker, both sides in: the decision is now, and Add photos counts what is left'],
    ],
    'add photos at the limit': [
      [dispute, 'at the limit there is nothing more to add'],
      [disputesSpec, 'split: photos up to the cap, then the real 422; both sides read the split'],
    ],
    loading: [[dispute, 'loading says so']],
    error: [[dispute, '429 and errors use the shared retry screen']],
    '404': [[dispute, '404: not one of yours']],
    offline: [[dispute, 'offline: the last copy with its time, and adding photos waits']],
    '429': [[dispute, '429 and errors use the shared retry screen']],
    'suspended, read only': [[dispute, 'suspended: read only']],
  },
  'Report sheet': {
    task: [
      [report, 'a reason and details send once; then a toast and the chip for this visit'],
      [
        reportsSpec,
        'a task: 201 with a toast and the chip, then a repeat is the 200 with the first date',
      ],
    ],
    person: [
      [report, 'profile ⋯ reports the person'],
      [reportsSpec, 'a person, a review and a chat message: one real report each'],
    ],
    'chat message': [
      [report, 'long-press on Ana’s message: report the message or Ana'],
      [
        report,
        'Enter on a focused message opens the same menu, and Report Ana sends a user report',
      ],
      [reportsSpec, 'a person, a review and a chat message: one real report each'],
    ],
    review: [
      [report, 'a review’s ⋯ reports the review; none on your own profile or reviews you wrote'],
      [reportsSpec, 'a person, a review and a chat message: one real report each'],
    ],
    'reason chosen': [
      [report, 'a reason and details send once; then a toast and the chip for this visit'],
      [report, 'More reasons shows Unsafe and Something else'],
    ],
    'details counter': [
      [report, 'a reason and details send once; then a toast and the chip for this visit'],
    ],
    sending: [[report, 'while sending, the button says so and nothing is sent twice']],
    'sent toast (201)': [
      [report, 'a reason and details send once; then a toast and the chip for this visit'],
    ],
    'already reported (200)': [
      [report, 'a repeat (200) says when it was first reported'],
      [
        reportsSpec,
        'a task: 201 with a toast and the chip, then a repeat is the 200 with the first date',
      ],
    ],
    '422 target': [
      [report, 'a %i says why and offers Close'],
      [
        reportsSpec,
        'a target that isn’t reportable is the real 422; the 11th in an hour shows the 429 countdown',
      ],
    ],
    '403 ACCOUNT_SUSPENDED': [[report, 'a %i says why and offers Close']],
    offline: [[report, 'offline: the button says why and sends nothing']],
    '429': [
      [report, 'a 429 counts down and keeps the reason and details'],
      [
        reportsSpec,
        'a target that isn’t reportable is the real 422; the 11th in an hour shows the 429 countdown',
      ],
    ],
  },
  'Something wrong (worker)': {
    'photos sent, with the release time': [
      [
        problem,
        'worker ⋯: chat and Something wrong?, with the release time once the photos are sent',
      ],
    ],
    'assigned or in progress': [[problem, 'worker Something wrong? while %s']],
  },
  'Worker ⋯ menu': {
    chat: [
      [
        problem,
        'worker ⋯: chat and Something wrong?, with the release time once the photos are sent',
      ],
    ],
    'ask to cancel': [
      [
        cancel,
        'the worker’s ask says nothing changes for their standing and never mentions the poster’s',
      ],
    ],
    'something wrong': [
      [
        problem,
        'worker ⋯: chat and Something wrong?, with the release time once the photos are sent',
      ],
    ],
  },
  'Task detail and profile ⋯': {
    'report this task': [
      [taskPage, 'Report this task from the menu opens the report form; Cancel returns focus'],
    ],
    'report the person': [
      [user, 'Report this person from the menu opens the report form; Cancel returns focus'],
    ],
    'hidden on your own': [
      [report, 'no ⋯ on your own task'],
      [report, 'your own profile and reviews you wrote have no ⋯'],
    ],
  },
  'Wallet home': {
    balance: [
      [
        wallet,
        'shows the balance, the held and cashing-out buckets, both actions and recent history',
      ],
    ],
    'held for tasks': [
      [
        wallet,
        'shows the balance, the held and cashing-out buckets, both actions and recent history',
      ],
    ],
    'cashing out': [
      [
        wallet,
        'shows the balance, the held and cashing-out buckets, both actions and recent history',
      ],
    ],
    'new account': [[wallet, 'a new account with no history says how to get points']],
    loading: [[wallet, 'loading shows a skeleton; an error offers Try again']],
    error: [[wallet, 'loading shows a skeleton; an error offers Try again']],
    'offline, last copy, actions off': [
      [wallet, 'offline it keeps the last copy and turns both actions off'],
    ],
    '429': [[wallet, 'a 429 on a refresh keeps what it had and counts down']],
    suspended: [
      [wallet, 'suspended: read-only with the reason'],
      [
        walletSpec,
        'each gate card the API can be put in: tier, no account, once a day, re-verify, suspended',
      ],
    ],
    '401': [[wallet, 'a 401 ends the session on the sign-in screen']],
    'payments not live': [[wallet, 'payments not live: a notice in place of the two actions']],
    'gate tier_too_low': [
      [wallet, gate],
      [
        walletSpec,
        'each gate card the API can be put in: tier, no account, once a day, re-verify, suspended',
      ],
    ],
    'gate reverify_required': [
      [wallet, gate],
      [
        walletSpec,
        'each gate card the API can be put in: tier, no account, once a day, re-verify, suspended',
      ],
    ],
    'gate no_payout_account': [
      [wallet, gate],
      [
        walletSpec,
        'each gate card the API can be put in: tier, no account, once a day, re-verify, suspended',
      ],
    ],
    'gate limit_reached': [
      [wallet, 'gate limit_reached says when the next cash-out can be made'],
      [
        walletSpec,
        'each gate card the API can be put in: tier, no account, once a day, re-verify, suspended',
      ],
    ],
    'gate under_review': [[wallet, 'gate under_review: cash-out is paused, nothing to press']],
    'pending card': [
      [
        cashIn,
        'pending: the card says it is not in the balance yet, and the sheet gives the details',
      ],
      [
        cashInSpec,
        'cancelled on the fake page: nothing credited, a card on Wallet that can be dismissed',
      ],
    ],
    'result toast': [
      [cashIn, 'paid: a toast, the new balance, and the card is gone'],
      [
        cashInSpec,
        'paid on the fake GCash page: credited by the webhook, then a toast and the new balance on Wallet',
      ],
    ],
    'result card': [
      [cashIn, cashInCard],
      [cashInSpec, 'the payment page closes unpaid: the card says so and offers to start again'],
    ],
  },
  History: {
    all: [
      [wallet, 'the filters keep only their kinds from the loaded pages and say so'],
      [
        walletSpec,
        'real history rows for adding, holding, settling, refunding and being paid, each filter on the phone',
      ],
    ],
    tasks: [
      [wallet, 'the filters keep only their kinds from the loaded pages and say so'],
      [
        walletSpec,
        'real history rows for adding, holding, settling, refunding and being paid, each filter on the phone',
      ],
    ],
    added: [
      [wallet, 'the filters keep only their kinds from the loaded pages and say so'],
      [
        walletSpec,
        'real history rows for adding, holding, settling, refunding and being paid, each filter on the phone',
      ],
    ],
    'cash-outs': [
      [wallet, 'the filters keep only their kinds from the loaded pages and say so'],
      [walletSpec, 'real cash-out rows: requested, paid and refunded, opening their status'],
    ],
    'filter empty, older pages exist': [
      [wallet, 'a filter empty so far, with older pages, offers to load older'],
    ],
    'filter empty, no older pages': [
      [wallet, 'a filter empty with no older pages says there are none'],
      [wallet, 'all empty points to Browse'],
    ],
    'every kind': [
      [wallet, 'every kind has its own words, amount and where it opens'],
      [
        walletSpec,
        'real history rows for adding, holding, settling, refunding and being paid, each filter on the phone',
      ],
    ],
    loading: [[wallet, 'loading shows a skeleton; an error offers Try again']],
    'next page failed': [[wallet, 'a next page that fails can be tried again']],
    '422 cursor': [[wallet, 'a 422 cursor reloads from the top and says why']],
    offline: [[wallet, 'offline shows the loaded history with its time']],
    '429': [[wallet, 'a 429 while paging counts down']],
  },
  'Add points': {
    'from Wallet': [
      [
        cashIn,
        'from Wallet: 500 by default, Maya can be chosen, and the payment page opens in the window the tap opened',
      ],
      [
        cashInSpec,
        'paid on the fake GCash page: credited by the webhook, then a toast and the new balance on Wallet',
      ],
    ],
    'from a task, shortfall filled': [
      [addPoints, 'with cash-in open, the shortfall is filled in and the task is named'],
      [addPoints, 'with cash-in not open, it says so and offers to lower the offer'],
      [cashIn, 'paid for a task: the toast goes back to the task'],
    ],
    Maya: [
      [
        cashIn,
        'from Wallet: 500 by default, Maya can be chosen, and the payment page opens in the window the tap opened',
      ],
    ],
    sending: [
      [
        cashIn,
        'from Wallet: 500 by default, Maya can be chosen, and the payment page opens in the window the tap opened',
      ],
    ],
    'answer lost, check again': [
      [
        cashIn,
        'a lost answer is unconfirmed: only Check again, with the same key and body, even after a reload',
      ],
      [cashIn, 'a timeout is unconfirmed too, and nothing is sent again by itself'],
      [cashInSpec, 'an aborted answer, a reload and Check again leave one cash-in for the key'],
    ],
    '422': [
      [cashIn, 'a 422 on points shows on the field'],
      [
        cashIn,
        'a chip sets the amount; out-of-range and over-today amounts are stopped before sending',
      ],
    ],
    '409 daily limit': [[cashIn, cashInRefusal]],
    '409 open payments': [
      [cashIn, cashInRefusal],
      [
        cashInSpec,
        'three open payments: the wallet closes adding, and a fourth is the real LIMIT_REACHED',
      ],
    ],
    '409 IDEMPOTENCY_CONFLICT': [
      [cashIn, cashInRefusal],
      [attempts, 'IDEMPOTENCY_CONFLICT drops the attempt and says so'],
    ],
    '502 PAYMENT_PROVIDER_UNAVAILABLE': [
      [
        cashIn,
        'a 502 from the provider is unconfirmed; Check again shows the failed payment it left',
      ],
    ],
    '429': [[cashIn, 'a 429 keeps the same key and counts down on the button']],
    '403 TIER_TOO_LOW': [
      [cashIn, cashInScreen],
      [cashInSpec, 'a profile that is not finished meets the real TIER_TOO_LOW'],
    ],
    '403 ACCOUNT_SUSPENDED': [
      [cashIn, cashInScreen],
      [addPoints, 'suspended for a task: the suspended screen, with the points safe'],
    ],
    '503 PAYMENTS_NOT_LIVE': [[cashIn, cashInScreen]],
    offline: [[cashIn, 'offline: the button is off and says why']],
  },
  'Payment page and pending': {
    'new window': [
      [
        cashIn,
        'from Wallet: 500 by default, Maya can be chosen, and the payment page opens in the window the tap opened',
      ],
      [cashIn, 'a payment page address that is not https is never opened'],
    ],
    'pending card': [
      [
        cashIn,
        'pending: the card says it is not in the balance yet, and the sheet gives the details',
      ],
    ],
    'pending sheet': [
      [
        cashIn,
        'pending: the card says it is not in the balance yet, and the sheet gives the details',
      ],
    ],
    'pop-up blocked': [
      [cashIn, 'pop-up blocked: Wallet shows the pending card with a link to the payment page'],
    ],
    offline: [
      [
        cashIn,
        'offline while waiting: the card stays, and asking pauses until the connection is back',
      ],
    ],
    '404': [
      [cashIn, 'a payment from another account on this phone is quietly forgotten'],
      [cashIn, 'the status page for a payment this account can’t see says so'],
    ],
  },
  'Cash-in result': {
    paid: [
      [cashIn, 'paid: a toast, the new balance, and the card is gone'],
      [done, 'done when: Carla’s 500 pts arrive only with the provider’s signed message'],
    ],
    'paid, back to your task': [[cashIn, 'paid for a task: the toast goes back to the task']],
    declined: [[cashIn, cashInCard]],
    cancelled: [
      [cashIn, cashInCard],
      [
        cashInSpec,
        'cancelled on the fake page: nothing credited, a card on Wallet that can be dismissed',
      ],
    ],
    'provider error': [[cashIn, cashInCard]],
    expired: [
      [cashIn, cashInCard],
      [cashInSpec, 'the payment page closes unpaid: the card says so and offers to start again'],
    ],
    'late payment': [[cashIn, 'a dismissed expired page that is paid late still says so']],
  },
  'Cash out': {
    form: [
      [cashOut, '1,000 to the default account by default, with the fee and what GCash receives'],
    ],
    'account picker': [[cashOut, 'the picker cannot choose an account that is still cooling down']],
    'confirm sheet': [
      [cashOut, 'review shows the confirm sheet; sending keeps one key and opens the status'],
    ],
    sending: [
      [cashOut, 'review shows the confirm sheet; sending keeps one key and opens the status'],
    ],
    requested: [
      [cashOut, 'review shows the confirm sheet; sending keeps one key and opens the status'],
      [cashOutSpec, 'to …1111 the provider never answers, so it stays Processing'],
    ],
    'not sure, check again': [
      [cashOut, lostCashOut],
      [
        cashOutSpec,
        'an aborted answer, a reload and Check again make one cash-out, paid to …4567, every ledger group zero',
      ],
      [
        stubbed,
        'a lost cash-out answer: nothing is sent again until Check again, which sends the same key and body',
      ],
    ],
    '409 INSUFFICIENT_POINTS': [
      [cashOut, '409 INSUFFICIENT_POINTS shows on the amount'],
      [
        cashOutSpec,
        'the real 409s: not enough points, a number still cooling down, and a second cash-out today',
      ],
    ],
    '409 PAYOUT_ACCOUNT_COOLING_DOWN': [
      [cashOut, '409 cooling down: says when, and another account can be picked'],
      [
        cashOutSpec,
        'the real 409s: not enough points, a number still cooling down, and a second cash-out today',
      ],
    ],
    '409 CASH_OUT_FROZEN': [[cashOut, cashOutRefusal]],
    '409 LIMIT_REACHED': [
      [cashOut, cashOutRefusal],
      [
        cashOutSpec,
        'the real 409s: not enough points, a number still cooling down, and a second cash-out today',
      ],
    ],
    '409 IDEMPOTENCY_CONFLICT': [
      [cashOut, 'a conflict asks to check and send again; a 422 shows on the field'],
      [
        done,
        'done when: confirm and rate both ways, then one cash-out per key after a lost answer and a reload',
      ],
    ],
    '422': [
      [cashOut, 'a conflict asks to check and send again; a 422 shows on the field'],
      [cashOut, 'less than the minimum, or more than available, is stopped before review'],
    ],
    '429': [[cashOut, 'a 429 counts down on the button']],
    '403 REVERIFY_REQUIRED': [[cashOut, cashOutRefusal]],
    '403 ACCOUNT_SUSPENDED': [[cashOut, cashOutRefusal]],
    '403 TIER_TOO_LOW': [[cashOut, cashOutRefusal]],
    '503 PAYMENTS_NOT_LIVE': [[cashOut, cashOutRefusal]],
    offline: [[cashOut, 'offline: nothing can be sent']],
  },
  'Cash-out status': {
    processing: [
      [cashOut, timeline],
      [cashOutSpec, 'to …1111 the provider never answers, so it stays Processing'],
    ],
    paid: [
      [cashOut, 'paid says when and where'],
      [
        cashOutSpec,
        'an aborted answer, a reload and Check again make one cash-out, paid to …4567, every ledger group zero',
      ],
    ],
    failed: [
      [cashOut, timeline],
      [cashOutSpec, 'to …2222 it fails, then comes back to Available, refunded'],
    ],
    refunded: [
      [cashOut, 'refunded says the points, fee included, are back'],
      [cashOutSpec, 'to …2222 it fails, then comes back to Available, refunded'],
    ],
    loading: [[cashOut, 'loading says so']],
    '404': [[cashOut, 'not found: it may belong to another account']],
    offline: [[cashOut, 'offline keeps the last status with its time']],
  },
  'Payout accounts': {
    list: [
      [payout, 'lists masked numbers, the default, and when a new one can be used'],
      [
        payoutSpec,
        'add, make default and remove for real; the typed number goes only into the one POST body',
      ],
    ],
    menu: [
      [payout, 'make default sends is_default and says so'],
      [payout, 'the default has no Make default; remove asks first and can be kept'],
    ],
    remove: [
      [payout, 'the default has no Make default; remove asks first and can be kept'],
      [
        payoutSpec,
        'add, make default and remove for real; the typed number goes only into the one POST body',
      ],
    ],
    'made default': [
      [payout, 'make default sends is_default and says so'],
      [
        payoutSpec,
        'add, make default and remove for real; the typed number goes only into the one POST body',
      ],
    ],
    empty: [[payout, 'empty: one way to add']],
    'limit of 3': [
      [payout, 'three accounts: adding is hidden and the limit is said'],
      [payout, 'the 409 limit backstop says so'],
    ],
    suspended: [[payout, 'suspended: read-only, no menus']],
    loading: [[payout, 'loading says so']],
    '404': [[payout, 'an account removed elsewhere: says so and reloads the list']],
  },
  'Add payout account': {
    form: [[payout, 'sends the channel and the digits once, then lists it with its 24-hour wait']],
    sending: [
      [payout, 'sends the channel and the digits once, then lists it with its 24-hour wait'],
    ],
    added: [
      [payout, 'sends the channel and the digits once, then lists it with its 24-hour wait'],
      [
        payout,
        'after adding, the typed number is in nothing the app keeps: query or mutation cache, storage, page or address',
      ],
      [
        payoutSpec,
        'add, make default and remove for real; the typed number goes only into the one POST body',
      ],
    ],
    '422 format': [
      [payout, 'a wrong format is stopped on the phone; the API’s 422s show on the field'],
      [payoutSpec, 'the real 422s: a wrong format and the same number twice'],
    ],
    '422 duplicate': [
      [payout, 'a wrong format is stopped on the phone; the API’s 422s show on the field'],
      [payoutSpec, 'the real 422s: a wrong format and the same number twice'],
    ],
    '429': [[payout, 'a 429 counts down on the button']],
    '403 TIER_TOO_LOW': [
      [payout, payoutRefusal],
      [payout, 'a tier-too-low wallet shows the verify screen before any typing'],
      [payoutSpec, 'a profile without ID verification meets the real TIER_TOO_LOW'],
    ],
    '403 REVERIFY_REQUIRED': [[payout, payoutRefusal]],
    offline: [[payout, 'offline: nothing is sent']],
  },
  'Done when': {
    'confirm, rate both ways, cash out to paid': [
      [
        done,
        'done when: confirm and rate both ways, then one cash-out per key after a lost answer and a reload',
      ],
      [
        stubbed,
        'confirm, then the stars on the success screen send one rating that shows as Hidden',
      ],
    ],
    'the same key repeated makes one cash-out': [
      [
        done,
        'done when: confirm and rate both ways, then one cash-out per key after a lost answer and a reload',
      ],
      [
        cashOutSpec,
        'an aborted answer, a reload and Check again make one cash-out, paid to …4567, every ledger group zero',
      ],
    ],
    'points added only by the payment webhook': [
      [done, 'done when: Carla’s 500 pts arrive only with the provider’s signed message'],
      [
        cashInSpec,
        'paid on the fake GCash page: credited by the webhook, then a toast and the new balance on Wallet',
      ],
    ],
    'a lost cash-out answer survives a reload': [
      [
        done,
        'done when: confirm and rate both ways, then one cash-out per key after a lost answer and a reload',
      ],
      [
        stubbed,
        'a lost cash-out answer: nothing is sent again until Check again, which sends the same key and body',
      ],
    ],
  },
};

function tableStates() {
  const html = readFileSync('design/i7-plan.html', 'utf8');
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

test('every state in the U6/U7 coverage table maps to tests, and only to table states', () => {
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
