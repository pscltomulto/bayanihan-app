import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { en } from '../src/i18n/en.ts';
import { fil } from '../src/i18n/fil.ts';
import { parseCsv } from './csv.mjs';
import { envFor, pilotProblems } from './pilot-check.mjs';

const ready = {
  API_ORIGIN: 'https://api.bayanihan.example',
  REVERB_ORIGIN: 'wss://api.bayanihan.example',
  PHOTO_ORIGIN: 'https://photos.bayanihan.example',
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
      'PHOTO_ORIGIN',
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
  assert.equal(scripts['build:pilot'], 'node scripts/pilot-check.mjs && npm run build');
  assert.equal(
    scripts['build:staging'],
    'node scripts/pilot-check.mjs --mode staging --allow-draft && tsc -b && vite build --mode staging',
  );
});

test('the check reads the env files vite build reads, in the same order, with the shell last', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pilot-env-'));
  const files = {
    '.env':
      'VITE_API_URL=https://from-env.example\nVITE_SUPPORT_CONTACT=env\nAPI_ORIGIN=https://from-env.example\n',
    '.env.local': 'VITE_I18N_REPORT=1\nVITE_SUPPORT_CONTACT=local\n',
    '.env.production': 'VITE_SUPPORT_CONTACT=production\nVITE_REVERB_KEY=prod-key\n',
    '.env.production.local': 'VITE_API_URL=http://localhost:8000\n',
    '.env.staging': 'VITE_SUPPORT_CONTACT=staging\n',
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);

  const production = envFor('production', dir, { VITE_REVERB_KEY: 'shell-key' });
  assert.equal(production.VITE_I18N_REPORT, '1');
  assert.equal(production.VITE_SUPPORT_CONTACT, 'production');
  assert.equal(production.VITE_API_URL, 'http://localhost:8000');
  assert.equal(production.VITE_REVERB_KEY, 'shell-key');
  assert.equal(envFor('staging', dir, {}).VITE_SUPPORT_CONTACT, 'staging');
  assert.equal(envFor('production', join(dir, 'missing'), { A: 'b' }).A, 'b');

  const refused = pilotProblems({ env: production, en, fil, sheet: reviewedSheet }).map(
    (problem) => problem.split(':')[0],
  );
  assert.ok(refused.includes('VITE_I18N_REPORT'), refused.join());
  assert.ok(refused.includes('VITE_API_URL'), refused.join());
});

test('the socket and photo origins the headers allow must be the ones the app uses', () => {
  const args = { en: withoutPending(en), fil: withoutPending(fil), sheet: reviewedSheet };
  const refusals = (env) => pilotProblems({ ...args, env }).map((problem) => problem.split(':')[0]);
  assert.deepEqual(refusals({ ...ready, REVERB_ORIGIN: 'wss://ws.bayanihan.example' }), [
    'REVERB_ORIGIN',
  ]);
  assert.deepEqual(refusals({ ...ready, REVERB_ORIGIN: 'wss://api.bayanihan.example:6001' }), [
    'REVERB_ORIGIN',
  ]);
  assert.deepEqual(
    refusals({
      ...ready,
      VITE_REVERB_PORT: '6001',
      REVERB_ORIGIN: 'wss://api.bayanihan.example:6001',
    }),
    [],
  );
  assert.deepEqual(refusals({ ...ready, VITE_REVERB_PORT: '' }), []);
  const noReverb = { ...ready };
  delete noReverb.REVERB_ORIGIN;
  assert.deepEqual(refusals(noReverb), ['REVERB_ORIGIN']);
  const noPhoto = { ...ready };
  delete noPhoto.PHOTO_ORIGIN;
  assert.deepEqual(refusals(noPhoto), ['PHOTO_ORIGIN']);
  assert.deepEqual(refusals({ ...ready, PHOTO_ORIGIN: 'http://photos.bayanihan.example' }), [
    'PHOTO_ORIGIN',
  ]);
  assert.deepEqual(refusals({ ...ready, PHOTO_ORIGIN: 'https://photos.bayanihan.example/' }), [
    'PHOTO_ORIGIN',
  ]);
});

test('a value with a $ is refused: vite build would expand it, and the check cannot see what it becomes', () => {
  const args = { en: withoutPending(en), fil: withoutPending(fil), sheet: reviewedSheet };
  const refusals = (env) => pilotProblems({ ...args, env }).map((problem) => problem.split(':')[0]);
  assert.deepEqual(refusals({ ...ready, VITE_SUPPORT_CONTACT: 'tulong@$DOMAIN' }), [
    'VITE_SUPPORT_CONTACT',
  ]);
  assert.deepEqual(refusals({ ...ready, API_ORIGIN: '${VITE_API_URL}' }), ['API_ORIGIN']);
  assert.ok(
    pilotProblems({ ...args, env: { ...ready, VITE_REVERB_KEY: 'key$1' } }).some((problem) =>
      /^VITE_REVERB_KEY: .*\$/.test(problem),
    ),
  );
  assert.deepEqual(refusals({ ...ready, PATH: '/usr/bin:$HOME/bin' }), []);
});
