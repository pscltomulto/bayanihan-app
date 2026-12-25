# Bayanihan app

The user-facing Progressive Web App for Bayanihan, a task marketplace for Dumaguete City. Neighbours post everyday tasks with a points reward held in escrow; verified locals apply, do the job and get paid in points. This app only talks to the Laravel API in [`../bayanihan-api`](../bayanihan-api) at `/api/v1`; every business rule lives there.

Stack (decision 0012): React 19, Vite 8, TypeScript 6, Tailwind CSS 4, React Router 8, TanStack Query, React Hook Form with Zod, i18next, Lucide icons, self-hosted Plus Jakarta Sans, vite-plugin-pwa with Workbox, and shadcn components on Radix UI. Tests use Vitest with Testing Library and MSW, and Playwright with axe.

## Getting started

```sh
nvm use                                  # Node 22, from .nvmrc
npm ci
npx playwright install chromium webkit   # once, for npm run e2e
cp .env.example .env.local
npm run dev                              # http://localhost:5173
```

`VITE_API_URL` in `.env.local` is the API's origin (the app adds `/api/v1`). The dev server and tests default it to `http://localhost:8000`; `npm run build` refuses to run without it, so a phone build never quietly calls localhost (CI sets it to the stubbed `http://localhost:8000`). `localhost:5173` and `localhost:8000` are the same site, so the API's session cookie travels with `credentials: 'include'`. Ports don't count, but the scheme and host do: the Herd site `https://bayanihan-api.test` is a different site from `localhost`, and the cookie silently stays behind. If you serve the app as `app.bayanihan.test`, the API must be on an `http://*.bayanihan.test` host too.

### Running the API locally

In `../bayanihan-api`, with MySQL and Redis running: `FRONTEND_URLS=http://localhost:5173,http://localhost:4173 php artisan serve --port=8000` (or the same variable in its `.env`). `GET /api/v1/auth/csrf` answering 403 `NOT_A_WEB_APP_ORIGIN` means the app's origin is missing from `FRONTEND_URLS`. Sign-in codes are written to `storage/logs/laravel.log` (`OTP_DRIVER=log`, local only).

## Scripts

| Script                  | What it does                                                                      |
| ----------------------- | --------------------------------------------------------------------------------- |
| `npm run dev`           | Vite dev server                                                                   |
| `npm run build`         | Type check, then production build into `dist/`                                    |
| `npm run preview`       | Serve `dist/`                                                                     |
| `npm run typecheck`     | TypeScript project build, no output                                               |
| `npm run lint`          | ESLint (typescript-eslint, react-hooks, jsx-a11y), zero warnings                  |
| `npm run format`        | Prettier, writes files                                                            |
| `npm run format:check`  | Prettier, check only                                                              |
| `npm test`              | Vitest unit and component tests                                                   |
| `npm run test:watch`    | Vitest in watch mode                                                              |
| `npm run e2e`           | Builds, serves on port 4173 and runs Playwright with axe                          |
| `npm run e2e:api`       | Playwright against the real API from `../bayanihan-api` (see below)               |
| `npm run check`         | lint, format:check, typecheck and test, the same steps CI runs first              |
| `npm run e2e:prod`      | Builds, serves through nginx with the production headers, runs those specs        |
| `npm run serve:prod`    | Serves `dist/` through the installed nginx on port 4180                           |
| `npm run nginx:render`  | Writes the nginx config for a host into `deploy/out/` (see Deploy)                |
| `npm run pilot-check`   | Refuses a pilot build while legal texts, Filipino review or settings are missing  |
| `npm run build:pilot`   | Runs the pilot check on the build's own settings, then builds; stops if not ready |
| `npm run build:staging` | The same in staging mode, Filipino drafts allowed                                 |
| `npm run icons`         | Redraws the app icons and iPhone startup images into `public/icons/`              |

`npm run e2e` checks the shell at 360, 768 and 1280 px in light and dark, and writes review screenshots to `test-results/shots/` (Chromium only; not committed). Playwright 1.65 cannot download its browsers on macOS 13; there, run `PLAYWRIGHT_CHROMIUM_CHANNEL=chrome npm run e2e -- --project=chromium` to use the installed Google Chrome, and rely on CI for WebKit.

Four specs run in Chromium only (`testIgnore` on the WebKit project in `playwright.config.ts`): `offline.spec.ts` and `update.spec.ts` need a service worker, and Playwright supports service workers only in Chromium-based browsers, so the iPhone offline and update checks are done on a real phone; `icons.spec.ts` checks the pixels of committed PNGs, which do not depend on the engine; `screenshots.spec.ts` writes review images.

### Testing against the API

`npm run e2e:api` runs the specs in `e2e/api/` in Chromium, one at a time, against the real Laravel API from `../bayanihan-api` (set `BAYANIHAN_API_DIR` to use another checkout). It needs MySQL and Redis running and an empty `bayanihan_e2e` database (`CREATE DATABASE bayanihan_e2e`); port 8000 must be free. Locally on macOS 13: `PLAYWRIGHT_CHROMIUM_CHANNEL=chrome npm run e2e:api`.

- Playwright starts the API with `php -S localhost:8000` from its `public/` folder and passes its settings as environment variables, which Laravel prefers over the API's `.env` (nothing is written into the API repo): database `bayanihan_e2e`, Redis databases 14 (sessions) and 15 (cache and rate limits), `QUEUE_CONNECTION=sync`, `OTP_DRIVER=log`, `FRONTEND_URLS=http://localhost:4173,http://localhost:5173`. The list is in `e2e/support/api/env.ts`.
- Before the run it calls `migrate:fresh --seed` and flushes both Redis databases; each spec file clears the rate limits again in `beforeAll`. The limits themselves are the API's real ones, so the 429 tests are real. The helpers refuse to run unless the database name ends in `_e2e` and the API is on `localhost`.
- Sign-in codes come from the API log: the helper notes the size of `storage/logs/laravel.log` before asking for a code and reads `OTP for [redacted]: <code>` from what was written after. Specs use the fake range `+63 900 000 0xxx`, one block of a hundred per spec file.
- Database changes the API has no endpoint for (expiring a code, closing an account) go through `php artisan tinker` with the same environment (`e2e/support/api/artisan.ts`).
- CI does not run these yet (no staging API); the verifier runs them locally. CI runs the unit tests and `npm run e2e` with the API answered by Playwright stubs.

## CI

`.github/workflows/ci.yml` runs the same checks and the Playwright run on every push to any branch and on every pull request, and uploads the report and screenshots as an artifact. Jobs have read-only permissions, a 15-minute timeout and checkouts without persisted credentials.

First-party GitHub actions (`actions/checkout`, `actions/setup-node`, `actions/cache`, `actions/upload-artifact`) are pinned to their major tag on purpose: GitHub maintains them and a major tag picks up their fixes. Any third-party action added later should be pinned to a full commit SHA.

## Project layout

```
e2e/                    Playwright specs; fixtures/u0-tokens.ts holds the u0 token values; support/switch-server.ts serves two builds for the update test
public/icons/           App icons and iPhone startup images (made by npm run icons)
public/licenses/        Licence for the bundled font
scripts/                make-icons.mjs, the brand mark and the iPhone screen list
src/
  main.tsx              Font, styles and router
  app/                  Route table and AppShell
  components/shell/     App bar, bottom tabs, desktop rail, nav items, useScreen, offline banner, update prompt
  components/install/   Install sheet (Android button, iPhone steps)
  components/ui/        shadcn components copied in as source (Sheet)
  pwa/                  Service worker registration, online status, install state
  screens/              One component per route
  styles/tokens.css     U0 colour tokens, light and dark
  styles/app.css        Tailwind import, token mapping, type scale, focus and motion rules
  test/                 Vitest setup and tests; test/msw/ holds the API stand-in (handlers and openapi examples)
design/                 Approved HTML mockups (u0–u9); design/u0-foundation.html is the shell reference
docs/                   Build plan and owner decisions
```

## Sign-in and verification (U1)

- **Session:** the app signs in with the API's session cookie (decision 0012 #4). `src/api/client.ts` keeps the CSRF token in memory only, renews it after any 419 (and resends once unless the request carries an `Idempotency-Key`), and on a 401 renews it and tells the app the session ended. At start the app asks `GET /auth/csrf` then `GET /me`; a 401 there just means "signed out". The device keeps only whether it was signed in and the person's own number (`src/auth/keep.ts`), both cleared by "Not now, sign out".
- **Guards** (`src/auth/guards.tsx`): guests see Welcome, Phone and Code; everyone else the app. An account that still has to accept the Terms and Privacy notice (`consent.required`) always lands on Before you start, and any `403 CONSENT_REQUIRED` sends it back there. After sign-in the app goes to Before you start, the first run (fields still missing) or Browse.
- **Screens:** `src/screens/auth/` (Welcome, Phone, Code, Before you start, first run), `src/screens/profile/` (profile page reused later as Edit profile, barangay sheet, tier 1 and skills from `GET /categories`), `src/screens/me/` (Me cards, What tiers mean), `src/screens/verify/` (intro, camera, upload path, check and send, ID check detail). Photos are made smaller on the phone (`src/lib/image/`, no package): profile photos at most 1600 px and about 300 KB, ID photos 2000 px.
- **Copy:** all sign-in copy is in `src/i18n/en.ts`; `fil.ts` has only the Welcome strings, and English shown while Filipino is chosen is marked `lang="en"`. An ESLint rule refuses English written straight into `src/screens/auth/`.
- **Consent wording:** Before you start and the ID step say ID photos are "deleted 90 days after the review" (the spec's retention); the lawyer still has to approve all consent text and the Terms and Privacy documents (`/terms` and `/privacy` hold a placeholder until then).
- **Tests:** component tests with MSW, `npm run e2e` (screens at 360, 768 and 1280 px, light and dark, with axe; keyboard-only and 200 % text in `e2e/u1-sweep.spec.ts`), and `npm run e2e:api` against the real API. `e2e/u1-coverage.spec.ts` reads the States column of the coverage table in `design/i4-plan.html` and fails if a state maps to no test, if a mapped title is no longer declared as a test, or if a covering file uses `.skip`, `.fixme`, `.only` or `.todo`. The table says which states come from the real API through the screens, which only by a direct request, and which from recorded answers.

## Browse and posting (U2, U3)

- **Browse** (`src/screens/BrowseScreen.tsx`, `src/screens/browse/`, `src/tasks/`): newest across Dumaguete by default; Near me (3 km, nearest) only after a tap, remembered on the device, with the position kept in memory and never in the address bar. Filters (area, distance, sort, category, lowest offer) live in the address bar and show as chips. Cursor paging; a 422 on the cursor quietly starts again from page 1. Offline shows what was loaded in this visit.
- **Map** (`src/map/`): MapLibre GL 6.20.0 in its own lazy `maplibre-*` chunk (about 290 KB gzip JS and 10 KB CSS, plus its 160 KB worker), loaded only when a map surface opens and never precached; tiles come from OpenFreeMap and are not cached. Only `approx_location` circles are drawn, never an exact pin. Browse has a strip above the list and a full map view (side by side from 1024 px); the task page has a small strip. Keyboard and screen-reader users reach each area through a hidden list of buttons. If the map cannot start, the list still works and the page says so in words.
- **Task page and profile** (`src/screens/task/`, `src/screens/user/`): text first, then photos, the approximate area and the fee sheet with the API's own numbers; the I can do this bar covers every apply state. Only the poster sees the exact spot.
- **Posting** (`src/screens/post/`, `src/post/`): three steps (what, where, when and points), a review and the posted screen. One draft per account is kept in IndexedDB with its photos (each at most 1600 px and 300 KB). The spot comes only from the phone's location. The fee is only what `GET /tasks/quote` returns. The deadline is picked in Manila time and sent as UTC without milliseconds.
- **One post per draft:** Post makes one `Idempotency-Key`, saves it with the draft before sending and keeps it until a definite answer (a 2xx or a 4xx). After 10 s the button says it is still posting; after 30 s, a lost connection or a server error (5xx) the post is "Couldn't confirm", edits lock (only Try again with the same key), and nothing is retried by itself. Changing the task makes a new key. Photos go up one by one after the task is created; before retrying one, the app re-reads the task's photo count (uploads have no key, gap N1), and credits it only when the count proves every photo in doubt landed. An upload with no answer in 60 s counts as lost; closing the tab while photos go up asks first, but they are not kept on the phone afterwards.
- **Drafts and sign-out:** Sign out clears the drafts, the photo uploads, the device keys and the position before it calls the API, so a failed sign-out leaves nothing behind. A post on its way records nothing while the sign-out runs; it is forgotten once `DELETE /auth/token` succeeds or answers 401, and if the sign-out fails it is recorded for the same account as usual. The one exception is the account's own draft while its post is sending or unconfirmed: it keeps its key until `DELETE /auth/token` succeeds or answers 401, so a failed sign-out never makes the poster send the same task again under a new key. Signing in drops any draft another account left on the phone, and a draft untouched for 30 days is dropped. A session that ends on its own (a 401) keeps that account's own draft, so the poster can sign in again and finish it; it is still dropped if someone else signs in next.
- **Tests:** `e2e/u2u3-coverage.spec.ts` maps every state in the coverage table of `design/i5-plan.html` to its tests, as the U1 guard does. `e2e/u2u3-sweep.spec.ts` runs axe at 360, 768 and 1280 px in light and dark, a keyboard-only walk and 200 % text. The done-when proofs (photo parts under 300 KB, one post per key after a lost request or answer, a zero-sum escrow group) are in `e2e/api/post-done.spec.ts`. The Chromium-only geolocation refusals are in `e2e/geo-refused.spec.ts`.

## Applying, work and chat (U4, U5)

- **Applying** (`src/screens/task/ApplyScreen.tsx`, `src/screens/application/`): the form sends the note, the start time in Manila time and up to 3 photos; the start pickers allow only times from now until before the deadline. Every refusal (closed, full, deadline, already applied, under review, released, tier) is the API's own answer. A lost answer offers Try again, and an `ALREADY_APPLIED` then counts as sent. The worker's application page shows what was sent, up to three questions each way, Withdraw and, once picked, Drop out with its standing cost.
- **Choosing** (`src/screens/applicants/`, `src/screens/application/PosterView.tsx`): applicants come in the API's order with its sort and filters (kept in the address bar), stars (the limit comes from the API) and the ⋯ menu for Close applications and Cancel task. The applicant page carries the task as `?task=` (gap N7); Pick states what happens to the pin, the others and the API's amounts.
- **The work** (`src/screens/task/WorkView.tsx`, `WorkDock.tsx`, `StartSheet.tsx`, `ProofScreen.tsx`, `Checking.tsx`, `CancelWork.tsx`): the poster and the picked worker share one page with a step bar. The exact spot shows only while the API sends it, in words with Open in Google Maps for the worker. Start takes optional before photos and one location check; the proof takes photos with a progress bar and a safe Try again. Confirm shows the API's held, fee and amount received; the countdown to the automatic payment turns amber in the last 2 hours. Cancel by agreement and the no-start cancel are in the ⋯ menu and the banner.
- **Chat** (`src/screens/chat/ChatScreen.tsx`, `src/realtime/`): Laravel Echo and pusher-js load in their own `realtime-*` chunk (not precached) only when a party opens a task. The channel name is the API's `chat_channel`, never built in the app. While the socket is down the page says "Reconnecting…" and then reads the thread and the task every 15 s. Messages written offline wait in memory and go out in order on reconnect. After a lost answer the thread is read again before "Tap to retry" (no key, gap N3). Text and photo limits are told apart by `errors.limit`.
- **Settings:** `VITE_REVERB_KEY`, `VITE_REVERB_HOST`, `VITE_REVERB_PORT` and `VITE_REVERB_SCHEME` (see `.env.example`). Without a key no socket is opened and the pages poll.
- **Tests:** `npm run e2e:api` also starts the API's Reverb on port 8081 with the e2e app id and key (`e2e/support/api/env.ts`) and stops it afterwards; the two-browser proof is `e2e/api/work-done.spec.ts`. In CI, `e2e/work-two-browsers.spec.ts` runs the same flow on a fake Reverb (`e2e/support/fake-reverb.ts`) in Chromium and WebKit. `e2e/u4u5-coverage.spec.ts` maps every state in the coverage table of `design/i6-plan.html` to its tests; `e2e/u4u5-sweep.spec.ts` runs axe at 360, 768 and 1280 px in light and dark.

## Ratings, problems, reports and the wallet (U6, U7)

- **Ratings** (`src/screens/task/Rating.tsx`): after Confirm the poster gets a success sheet with stars; both sides get a card on the task page until the API's `rate_until`. A sent rating shows as Hidden until the other side rates or 7 days after completion. Every refusal (already rated, closed, not finished, suspended, blocked words, stars) is the API's own answer.
- **Problems** (`src/screens/trust/ProblemScreen.tsx`, `DisputeNote.tsx`, `RespondScreen.tsx`, `DisputeScreen.tsx`): the poster reports a problem from Not quite done? or the ⋯ menu until the automatic payment; photos go through the same ≤300 KB pipeline as proofs. Both task pages say what is on hold and until when; the worker gives their side at `/disputes/:ulid/respond`, and `/disputes/:ulid` shows both sides, photos (30-minute links, re-read once when one expires), Add photos · N left and the team's decision. The dispute is re-read every 15 s while it is open.
- **Reports** (`src/screens/trust/Report.tsx`): a task, a person, a chat message (long-press, right-click or Enter on a focused message) or a review. "You reported this" lasts for the visit only (`src/trust/reported.ts`).
- **Wallet** (`src/screens/wallet/`, `src/wallet/`): balance, history with four filters, Add points through the provider's page in a new window, Cash out with a confirm sheet and a status timeline, and payout accounts (numbers only ever masked; the typed number lives only in the form and the one POST body). Points are credited only by the provider's signed message to the API, never by coming back from the payment page.
- **Money requests** (`src/wallet/attempts.ts`): every cash-in and cash-out keeps its `Idempotency-Key`, points and account on the phone before it is sent; if that save fails nothing is sent. A 5xx, a 419, a 401, a cut connection or a timeout leaves it "not sure" with only Check again, which sends the same key and body; nothing is ever re-sent by itself. Sign-out keeps the account's own attempts and tracked cash-ins so Check again still works after signing back in; signing in as another account drops them. A form whose account changes in another tab starts over and ignores answers meant for the old account.
- **Tests:** `npm run e2e:api` turns on the API's fake payment provider and a Redis queue worker for the e2e database (Redis DBs 14 and 15, so the dev queue is never read). The done-when proof is `e2e/api/trust-wallet-done.spec.ts` (confirm → rate both ways → cash out after a lost answer and a reload, one cash-out per key, every ledger group zero; points only from the signed message), with `e2e/trust-wallet.spec.ts` as its stubbed half for CI. `e2e/u6u7-coverage.spec.ts` maps every state in the coverage table of `design/i7-plan.html` to its tests; `e2e/u6u7-sweep.spec.ts` runs axe at 360, 768 and 1280 px in light and dark and a keyboard walk.

## Me, notifications and Filipino (U8)

- **Me** (`src/screens/MeScreen.tsx`, `src/screens/me/`): the hub with tier, standing and rating; Edit profile and skills (`/me/edit`, photo saved on pick, partial failures name the part saved), Standing (`/me/standing`, the latest drop is read from the newest `standing_lowered` notice), Signed-in devices with Sign out everywhere (`/me/devices`), push settings (Coming soon, no permission prompt), Help and safety, the language sheet, Sign out and the closing sheet.
- **Notifications** (`src/notifications/`, `src/screens/notifications/`): the bell asks for the unread count every 60 s while the app is on screen and again on focus; one table maps each of the 27 kinds to its icon, heading and where it opens (`new_sign_in` and `account_warning` open a sheet; an unknown kind opens nothing). Nothing from the list is stored on the phone.
- **Language:** the account's language is applied whenever `/me` loads, unless a choice made on this phone has not reached the account yet; Me → Language saves it to the account (`PATCH /me`), or on this phone only while the account is suspended. Other open tabs follow. Dates use `fil-PH` in Filipino.
- **Filipino:** `src/i18n/fil.ts` is a full draft; every string's review status lives in `i18n/fil-review.csv` (key, en, fil, status `draft|reviewed`, note). `npm run i18n:export` refreshes the sheet from the dictionaries (a row whose Filipino changed goes back to `draft`); `npm run i18n:import` writes a reviewed sheet back into `fil.ts`. Text the API wrote (notice lines, system chat lines, a suspension reason) stays English and is marked `lang="en"`. Test builds set `VITE_I18N_REPORT=1`, so a key missing in Filipino is recorded in `window.__i18nMisses` instead of falling back to English; `e2e/fil-sweep.spec.ts` fails on any.
- **Tests:** `e2e/u8-sweep.spec.ts` runs axe on every U8 screen and sheet at 360, 768 and 1280 px, light and dark, in English and Filipino, plus keyboard walks (Me → Language → Filipino, bell → notice → task, Sign out everywhere) and text at 200 %.

### Screen-reader check (real phones, before the pilot)

Automated checks cannot hear the app. Once per release, in English and Filipino:

- **iPhone, VoiceOver (iOS 16.4 or later, installed app):** swipe through Browse from the top: the skip link, the title, the bell ("Notifications, 2 unread"), each task card read as one item with its points spoken as points and pesos. Open the bell: each notice is read with its heading, "Unread." where it is, and its time; the English line under a Filipino heading is read with the English voice. Me → Language → Filipino → Save: the toast is announced and focus returns to Language. Open Sign out: the dialog's title and text are read first and focus stays inside it until it closes.
- **Android, TalkBack (Chrome, installed app):** the same walk; also the standing meter is read as "92 of 100, Good", the skills chips as toggles with their state, and a countdown after a 429 is read once, not every second.
- Note any place where focus is lost (lands on the page instead of the control that opened a sheet), a label that differs from the visible text, or English read with the Filipino voice.

## Design tokens

Colours live in `src/styles/tokens.css` as the U0 names (`--bg`, `--card`, `--fg`, `--pri`, …), with dark values under `prefers-color-scheme: dark`; the app follows the phone's theme. `src/styles/app.css` maps them into Tailwind (`bg-bg`, `text-fg`, `bg-pri`, …) and defines the type scale in rem (`text-display`, `text-title`, `text-section`, `text-body`, `text-meta`, `text-label`). Values come from the Tokens table in `design/u0-foundation.html`.

## PWA

`vite-plugin-pwa` writes `manifest.webmanifest` and a Workbox service worker (`sw.js`) at build time; there is no service worker in `npm run dev`.

- **Kept on the phone (precache):** `index.html`, the built JS and CSS, the Latin and Latin Extended Plus Jakarta Sans files, `favicon.svg` and the manifest. Each screen is its own file, loaded when first opened (lazy routes in `src/app/router.tsx`) and precached for offline. `e2e/pwa-manifest.spec.ts` measures what a phone downloads, gzip-compressed: the precache must stay at or under 460 KB (raised from 300 KB for I5, to 390 KB and then 400 KB for I6, and to 460 KB for I7) and the MapLibre files (`maplibre-*`) and the live-chat chunk (`realtime-*`, Laravel Echo and pusher-js) must be the only built scripts and styles left out of it, and the entry scripts (`index.html`'s module script and its preloads, without the first screen's own chunk) under 200 KB; both numbers are printed on every run.
- **Never cached:** anything from the API or any other origin (there is no runtime caching at all, so no API answer, private data or balance is ever stored by the service worker), the manifest icons and iPhone startup images (the phone fetches them when the app is installed), the Vietnamese font subset and `/licenses/`.
- **Offline:** any in-app address opens the cached shell. `/api/`, `/sanctum/`, `/broadcasting/` and any path ending in a file name are left to the network. `useOnlineStatus()` (`src/pwa/useOnlineStatus.ts`) drives the offline banner and is what later screens use to say "Needs a connection"; nothing is queued for later.
- **Updates:** a new version waits until the person taps Reload on the "A new version is ready" prompt; the app never reloads by itself. It looks for a new version every hour while open and when the app comes back to the screen, at most once an hour. Only the tab where Reload is tapped reloads; other open tabs show the same prompt. `<meta name="app-build">` carries `VITE_BUILD_ID`: CI sets it to the commit SHA, otherwise it is `dev`.
- **Install:** the Me screen shows an Install app row when the browser can install: Chrome's own prompt on Android, Add to Home Screen steps on iPhone (an app's built-in browser, such as Facebook or Messenger, is told to open the page in Safari instead); hidden once installed or where installing is not possible. `offerInstall()` in `src/pwa/useInstall.ts` opens the same sheet after a first success (wired in I5/I6), at most once a visit and not again for 14 days after it is closed.
- **Icons:** `npm run icons` redraws `public/icons/` from `scripts/icons/mark.svg` with Playwright's Chromium (set `PLAYWRIGHT_CHROMIUM_CHANNEL=chrome` on macOS 13). The output is byte-identical on the same machine; `e2e/icons.spec.ts` checks sizes, transparency and the maskable safe zone. The iPhone screen list is `scripts/icons/splash.json`.

### Real-phone check

Installing and service workers need HTTPS. Until there is a host, use a temporary Cloudflare quick tunnel from the dev Mac (`cloudflared` is a Mac tool, installed with Homebrew, not a project package):

```sh
npm run build && npm run preview -- --port 4173
cloudflared tunnel --url http://localhost:4173    # prints a random https://….trycloudflare.com address
```

The address is public while the tunnel runs (the static shell only, no data); stop it after the check and delete the test install from the phones, since it is a different app from the real one. For the update step, rebuild with another `VITE_BUILD_ID` while the tunnel keeps running.

- **Android, Chrome:** Me → Install app → Install → icon on the home screen (maskable shape, no white ring) → opening it shows the teal splash and no browser bar → airplane mode, open → shell and offline banner → back online, serve a new build, open → "A new version is ready" → Reload.
- **iPhone, Safari (iOS 16.4 or later):** Me → Install app shows the steps → Share → Add to Home Screen → icon → teal startup image → opens without Safari's bars → airplane mode, open → shell and offline banner → back online, serve a new build, close the app fully and reopen → "A new version is ready" → Reload.

- **ID and selfie camera (both phones):** Me → Verify my ID → tick the consent → Take ID photo → the rear camera opens with the frame → Use this photo → the front camera opens with the oval and tips → Check and send. Also in the installed (standalone) iPhone app, where Safari has had camera quirks; deny the camera once and check the upload fallback; on iPhone check that a HEIC library photo is refused or converted and that a selfie upload offers only the camera.

## Deploy

The app is a static build behind nginx, on its own origin (`app.<domain>`), talking to the API on `api.<domain>` with cookies (decision 0012 #4). Nothing here depends on the host yet; what the owner still has to supply is at the end.

1. **Build settings** (`.env.production`, or `.env.staging` for staging; the pilot check reads `.env`, `.env.local`, `.env.<mode>`, `.env.<mode>.local` and then the shell, as `vite build` does, so a stray `.env.local` is judged too): `VITE_API_URL=https://api.<domain>`, `API_ORIGIN` (the same origin, also used for the headers), `REVERB_ORIGIN` (the `wss://` origin of the Reverb host and port) and `PHOTO_ORIGIN` (the `https://` origin the API serves photos from), `VITE_REVERB_KEY`, `VITE_REVERB_HOST`, `VITE_REVERB_PORT=443`, `VITE_REVERB_SCHEME=https`, `VITE_SUPPORT_CONTACT`, `VITE_BUILD_ID` (the commit).
2. **Build:** `npm run build:pilot` runs the pilot check first and builds only if it passes. It refuses while the Terms or Privacy notice are placeholders, any Filipino string is still `draft` in `i18n/fil-review.csv`, the support contact is empty, the API is not `https`, `API_ORIGIN` is not the origin of `VITE_API_URL`, `REVERB_ORIGIN` is not where the app opens its socket, `PHOTO_ORIGIN` is missing or not one exact `https` origin (photo addresses come from the API, so the build cannot check the host itself), `VITE_I18N_REPORT` is set, any of these settings contains `$` (Vite would expand it, so the check could not see the real value), or Reverb has no key or is not `https`. `npm run build:staging` allows the Filipino drafts and nothing else.
3. **nginx config:** `SERVER_NAME=app.<domain> ROOT=/var/www/bayanihan-app API_ORIGIN=https://api.<domain> REVERB_ORIGIN=wss://<reverb host> PHOTO_ORIGIN=https://<photo host> npm run nginx:render` writes `deploy/out/app.conf` (TLS on by default: the `default_server` on 443 and 80 for IPv4 and IPv6, so its `ssl_protocols` (TLS 1.2 and 1.3) are the ones the TLS handshake uses (nginx allows one `default_server` per address, so on a host shared with the API, the API's server blocks must not claim it, and Ubuntu's stock site, which claims it too, must go: `sudo rm /etc/nginx/sites-enabled/default` before `nginx -t`, or nginx refuses to start with a duplicate default server); `http2` as a `listen` parameter, which the nginx of Ubuntu 22.04 and 24.04 understands; Let's Encrypt paths, and a port-80 server that redirects to `https://<SERVER_NAME>`; the origins must be exact `https://` and `wss://` origins; `HSTS_MAX_AGE` defaults to one day, and less is refused under TLS). The template is `deploy/nginx/app.conf.template`; the header values come from `deploy/headers.mjs`, the same module the headers spec checks.
4. **Copy and reload:** first record what the build names, one folder per host: `npm run assets:record -- --releases deploy/out/releases/<host> --id $(date -u +%Y%m%dT%H%M%S)-$(git rev-parse --short HEAD)`. Then the hashed files, keeping the old ones: `rsync -a dist/assets/ <host>:/var/www/bayanihan-app/assets/` (no `--delete`: a tab still open on the last release loads its screens lazily, and those files must still be there). Then the rest, so `index.html` and `sw.js` only ever name files already in place: `rsync -a --delete --exclude /assets/ dist/ <host>:/var/www/bayanihan-app/`. If a copy fails, run both again from the start. Then `nginx -t && systemctl reload nginx`. **Pruning**, never while a deploy is running or half done: `ssh <host> 'cd /var/www/bayanihan-app && cat index.html sw.js && echo && echo "=== assets ===" && ls assets' | npm run --silent assets:prune -- --releases deploy/out/releases/<host> | ssh <host> 'cd /var/www/bayanihan-app/assets && xargs -r rm --'`. It works out from the served pages which recorded release is live, and deletes only files that neither that release, the one recorded before it, nor any recorded after it names. It deletes nothing when the live release is not recorded on this machine, so prune from the machine that deployed it. File times can't say which files are stale: rsync keeps each file's build time, so a live file can be months old. `index.html`, `sw.js` and `manifest.webmanifest` are `no-cache`; `/assets/*` is `immutable`; any other path falls back to `index.html`; a missing `/assets/*` or root-level script, and any `/api/` or `/sanctum/` address, is a plain-text 404, never the app's HTML.
5. **Check it:** the remote specs (`e2e/remote/`), once the host exists.

Headers (all responses): the Content-Security-Policy from `deploy/headers.mjs` (`script-src 'self'`, no inline script; `style-src 'unsafe-inline'` only for Radix's scroll-lock `<style>`; `font-src 'self'`, as the app declares only the Latin and Latin Extended font files, which Vite emits as files), `Referrer-Policy: strict-origin-when-cross-origin` (task and profile addresses never reach OpenFreeMap or the photo host), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=(), payment=()` and `Cross-Origin-Opener-Policy: same-origin` (the cash-in window still opens; `e2e/cash-in-window.spec.ts`). MapLibre's worker is a same-origin `.mjs` asset served as `text/javascript`; the map loads only from `tiles.openfreemap.org` through `fetch`, hence its one `connect-src` entry.

Locally, `npm run serve:prod` serves `dist/` through the installed nginx on port 4180 with the same config (TLS off) and `npm run e2e:prod` runs the headers, cash-in window, map and stubbed core-loop specs against it; CI does the same on both engines.

**Still needed from the owner before going live:** the domain and host (plan question 1), the API deployed to staging and production, the photo origin, the Terms and Privacy texts in English and Filipino, the support contact, a native Filipino reviewer, and the production Reverb key.

## Later

- `ignore-scripts=true` in `.npmrc`. Checked at I3 with `npm query ':attr(scripts, [install])'` (and `preinstall`, `postinstall`): no installed package has one.
- Filipino review: every string in `i18n/fil-review.csv` is a draft until a native speaker named by the owner marks it `reviewed`; the pilot check refuses a production build while any row is `draft`.
- Unit test timeout: `testTimeout` is 20 s because each Vitest worker transforms the lazy screens on first use; revisit if the suite gets faster.

## Licences

- Plus Jakarta Sans (via `@fontsource-variable/plus-jakarta-sans`): SIL Open Font License 1.1. The font files are bundled into `dist/assets`; the licence ships at `/licenses/plus-jakarta-sans-OFL.txt`.
- Lucide icons: ISC.
- `src/components/ui/sheet.tsx` is copied from shadcn/ui (MIT); the notice is at the top of the file. Radix UI, clsx, tailwind-merge, tw-animate-css, vite-plugin-pwa and Workbox are MIT.
- TanStack Query, React Hook Form, Zod, `@hookform/resolvers`, i18next, react-i18next and MSW (tests only) are MIT.
- Laravel Echo 2.6.3 and pusher-js 8.6.0 (live chat, decision 0012 #5) are MIT; pusher-js brings tweetnacl (Unlicense, public domain) for encrypted channels, which the app does not use.
- Every other runtime and build package is MIT or Apache-2.0; `@axe-core/playwright` is MPL-2.0 and used in tests only.
