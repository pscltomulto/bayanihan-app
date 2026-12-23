import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { en } from '../src/i18n/en.ts';
import { fil } from '../src/i18n/fil.ts';
import { parseCsv } from './csv.mjs';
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
// The sheet's own numbers, so the test follows it as strings are added and rows are reviewed.
const counts = (sheet) => {
  const [, ...rows] = parseCsv(sheet.replace(/^\uFEFF/, ''));
  const format = (n) => n.toLocaleString('en-US');
  return {
    drafts: format(rows.filter((row) => row[3] !== 'reviewed').length),
    total: format(rows.length),
  };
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
  const { drafts, total } = counts(sheet);
  assert.ok(problems[1].includes(`${drafts} of ${total} strings are draft`), problems[1]);
});

test('a reviewed row in today’s sheet counts as done: one fewer draft out of the same total', () => {
  const today = readFileSync(new URL('../i18n/fil-review.csv', import.meta.url), 'utf8');
  const draft = today.split('\n').find((line) => /^[\w.]+,[^"]*,draft,$/.test(line));
  const sheet = today.replace(`\n${draft}\n`, `\n${draft.replace(/,draft,$/, ',reviewed,')}\n`);
  assert.notEqual(sheet, today);
  const { drafts, total } = counts(today);
  const problem = pilotProblems({ env: {}, en, fil, sheet }).find((line) =>
    line.startsWith('Filipino review'),
  );
  const fewer = (Number(drafts.replace(/,/g, '')) - 1).toLocaleString('en-US');
  assert.equal(
    problem,
    `Filipino review: ${fewer} of ${total} strings are draft in i18n/fil-review.csv.`,
  );
  assert.deepEqual(counts(sheet), { drafts: fewer, total });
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
