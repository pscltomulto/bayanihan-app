import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { en } from '../src/i18n/en.ts';
import { fil } from '../src/i18n/fil.ts';
import { pilotProblems } from './pilot-check.mjs';

const ready = {
  API_ORIGIN: 'https://api.bayanihan.example',
  VITE_API_URL: 'https://api.bayanihan.example',
  VITE_SUPPORT_CONTACT: 'tulong@bayanihan.example',
  VITE_REVERB_KEY: 'live-key',
  VITE_REVERB_HOST: 'api.bayanihan.example',
  VITE_REVERB_PORT: '443',
  VITE_REVERB_SCHEME: 'https',
};
const withoutPending = (dictionary) => {
  const legal = { ...dictionary.legal, termsText: 'Terms.', privacyText: 'Privacy.' };
  delete legal.pending;
  return { ...dictionary, legal };
};
const reviewedSheet = 'key,en,fil,status,note\nlegal.terms,Terms,Mga Tuntunin,reviewed,\n';

test('today’s tree is refused: legal placeholders, draft Filipino, no support contact, plain http', () => {
  const sheet = readFileSync(new URL('../i18n/fil-review.csv', import.meta.url), 'utf8');
  const problems = pilotProblems({
    env: { VITE_API_URL: 'http://localhost:8000' },
    en,
    fil,
    sheet,
  });
  // Every row of today's sheet is a draft; the count follows the sheet as strings are added.
  const rows = (sheet.match(/,draft,/g) ?? []).length.toLocaleString('en-US');
  assert.deepEqual(
    problems.map((problem) => problem.split(':')[0]),
    [
      'Legal texts',
      'Filipino review',
      'VITE_SUPPORT_CONTACT',
      'VITE_API_URL',
      'API_ORIGIN',
      'VITE_REVERB_KEY',
    ],
  );
  assert.ok(problems[1].includes(`${rows} of ${rows} strings are draft`), problems[1]);
});

test('a ready fixture passes', () => {
  assert.deepEqual(
    pilotProblems({
      env: ready,
      en: withoutPending(en),
      fil: withoutPending(fil),
      sheet: reviewedSheet,
    }),
    [],
  );
});

test('each refusal on its own: a [[marker]], one draft row, wss missing, an http API', () => {
  const marked = {
    ...withoutPending(en),
    help: { ...en.help, contact: 'Write to [[support email]]' },
  };
  assert.deepEqual(
    pilotProblems({ env: ready, en: marked, fil: withoutPending(fil), sheet: reviewedSheet }).map(
      (problem) => problem.split(':')[0],
    ),
    ['Legal texts'],
  );
  const oneDraft = `${reviewedSheet}legal.privacy,Privacy,"Abiso, privacy",draft,\n`;
  assert.match(
    pilotProblems({
      env: ready,
      en: withoutPending(en),
      fil: withoutPending(fil),
      sheet: oneDraft,
    })[0],
    /^Filipino review: 1 of 2 strings are draft/,
  );
  assert.deepEqual(
    pilotProblems({
      env: { ...ready, VITE_REVERB_SCHEME: 'http' },
      en: withoutPending(en),
      fil: withoutPending(fil),
      sheet: reviewedSheet,
    }).map((problem) => problem.split(':')[0]),
    ['VITE_REVERB_SCHEME'],
  );
});

test('--allow-draft lets staging through with draft Filipino, and nothing else', () => {
  const sheet = 'key,en,fil,status,note\nlegal.terms,Terms,Mga Tuntunin,draft,\n';
  const args = { env: ready, en: withoutPending(en), fil: withoutPending(fil), sheet };
  assert.equal(pilotProblems(args).length, 1);
  assert.deepEqual(pilotProblems({ ...args, allowDraft: true }), []);
});

test('the command exits 1 and names every problem on today’s tree', () => {
  assert.throws(
    () =>
      execFileSync(process.execPath, ['scripts/pilot-check.mjs'], {
        env: { PATH: process.env.PATH, VITE_API_URL: 'http://localhost:8000' },
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    (error) => error.status === 1 && /Not ready for the pilot/.test(error.stderr),
  );
});

test('a build that reports missing strings, or calls an API the headers do not allow, is refused', () => {
  const args = { en: withoutPending(en), fil: withoutPending(fil), sheet: reviewedSheet };
  assert.deepEqual(
    pilotProblems({ ...args, env: { ...ready, VITE_I18N_REPORT: '1' } }).map(
      (problem) => problem.split(':')[0],
    ),
    ['VITE_I18N_REPORT'],
  );
  assert.deepEqual(
    pilotProblems({
      ...args,
      env: { ...ready, VITE_API_URL: 'https://api.bayanihan.example/v1' },
    }),
    [],
  );
  assert.deepEqual(
    pilotProblems({
      ...args,
      env: { ...ready, API_ORIGIN: 'https://other.bayanihan.example' },
    }).map((problem) => problem.split(':')[0]),
    ['API_ORIGIN'],
  );
  const noOrigin = { ...ready };
  delete noOrigin.API_ORIGIN;
  assert.deepEqual(
    pilotProblems({ ...args, env: noOrigin }).map((problem) => problem.split(':')[0]),
    ['API_ORIGIN'],
  );
});

test('the production build runs the pilot check first', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(scripts['build:pilot'], /^node [^&]*scripts\/pilot-check\.mjs && npm run build$/);
  assert.match(
    scripts['build:staging'],
    /^node --env-file-if-exists=\.env\.staging scripts\/pilot-check\.mjs --allow-draft && tsc -b && vite build --mode staging$/,
  );
});
