# Bayanihan app

The user-facing Progressive Web App for Bayanihan, a task marketplace for Dumaguete City. Neighbours post everyday tasks with a points reward held in escrow; verified locals apply, do the job and get paid in points. This app only talks to the Laravel API in [`../bayanihan-api`](../bayanihan-api) at `/api/v1`; every business rule lives there.

Stack (decision 0012): React 19, Vite 8, TypeScript 6, Tailwind CSS 4, React Router 8, Lucide icons, self-hosted Plus Jakarta Sans. Tests use Vitest with Testing Library, and Playwright with axe.

## Getting started

```sh
nvm use                                  # Node 22, from .nvmrc
npm ci
npx playwright install chromium webkit   # once, for npm run e2e
cp .env.example .env.local
npm run dev                              # http://localhost:5173
```

`VITE_API_URL` in `.env.local` points at the API. Locally that is `http://localhost:8000/api/v1`: `localhost:5173` and `localhost:8000` are the same site, so the API's session cookie works. If you serve the app as `app.bayanihan.test` instead, the API must be on a `.bayanihan.test` host too.

## Scripts

| Script                 | What it does                                                         |
| ---------------------- | -------------------------------------------------------------------- |
| `npm run dev`          | Vite dev server                                                      |
| `npm run build`        | Type check, then production build into `dist/`                       |
| `npm run preview`      | Serve `dist/`                                                        |
| `npm run typecheck`    | TypeScript project build, no output                                  |
| `npm run lint`         | ESLint (typescript-eslint, react-hooks, jsx-a11y), zero warnings     |
| `npm run format`       | Prettier, writes files                                               |
| `npm run format:check` | Prettier, check only                                                 |
| `npm test`             | Vitest unit and component tests                                      |
| `npm run test:watch`   | Vitest in watch mode                                                 |
| `npm run e2e`          | Builds, serves on port 4173 and runs Playwright with axe             |
| `npm run check`        | lint, format:check, typecheck and test, the same steps CI runs first |
| `npm run icons`        | Redraws the app icons and iPhone startup images into `public/icons/` |

`npm run e2e` checks the shell at 360, 768 and 1280 px in light and dark, and writes review screenshots to `test-results/shots/` (Chromium only; not committed). Playwright 1.65 cannot download its browsers on macOS 13; there, run `PLAYWRIGHT_CHROMIUM_CHANNEL=chrome npm run e2e -- --project=chromium` to use the installed Google Chrome, and rely on CI for WebKit.

Three specs run in Chromium only (`testIgnore` on the WebKit project in `playwright.config.ts`): `offline.spec.ts` needs a service worker, and Playwright supports service workers only in Chromium-based browsers, so the iPhone offline check is done on a real phone; `icons.spec.ts` checks the pixels of committed PNGs, which do not depend on the engine; `screenshots.spec.ts` writes review images.

## CI

`.github/workflows/ci.yml` runs the same checks and the Playwright run on every push to any branch and on every pull request, and uploads the report and screenshots as an artifact. Jobs have read-only permissions, a 15-minute timeout and checkouts without persisted credentials.

First-party GitHub actions (`actions/checkout`, `actions/setup-node`, `actions/cache`, `actions/upload-artifact`) are pinned to their major tag on purpose: GitHub maintains them and a major tag picks up their fixes. Any third-party action added later should be pinned to a full commit SHA.

## Project layout

```
e2e/                    Playwright specs; fixtures/u0-tokens.ts holds the u0 token values
public/licenses/        Licence for the bundled font
src/
  main.tsx              Font, styles and router
  app/                  Route table and AppShell
  components/shell/     App bar, bottom tabs, desktop rail, nav items, useScreen
  screens/              One component per route
  styles/tokens.css     U0 colour tokens, light and dark
  styles/app.css        Tailwind import, token mapping, type scale, focus and motion rules
  test/                 Vitest setup and tests
design/                 Approved HTML mockups (u0–u9); design/u0-foundation.html is the shell reference
docs/                   Build plan and owner decisions
```

## Design tokens

Colours live in `src/styles/tokens.css` as the U0 names (`--bg`, `--card`, `--fg`, `--pri`, …), with dark values under `prefers-color-scheme: dark`; the app follows the phone's theme. `src/styles/app.css` maps them into Tailwind (`bg-bg`, `text-fg`, `bg-pri`, …) and defines the type scale in rem (`text-display`, `text-title`, `text-section`, `text-body`, `text-meta`, `text-label`). Values come from the Tokens table in `design/u0-foundation.html`.

## Later

- `ignore-scripts=true` in `.npmrc`, once every dependency's install scripts have been checked.
- A Content-Security-Policy response header, set where the app is hosted (I3).
- The offline banner slot above the tab bar (I3).

## Licences

- Plus Jakarta Sans (via `@fontsource-variable/plus-jakarta-sans`): SIL Open Font License 1.1. The font files are bundled into `dist/assets`; the licence ships at `/licenses/plus-jakarta-sans-OFL.txt`.
- Lucide icons: ISC.
- Every other runtime and build package is MIT or Apache-2.0; `@axe-core/playwright` is MPL-2.0 and used in tests only.
