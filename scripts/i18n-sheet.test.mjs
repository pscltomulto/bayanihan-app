import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './csv.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sheet = join(root, 'i18n/fil-review.csv');
const dictionary = join(root, 'src/i18n/fil.ts');
const run = (...args) =>
  execFileSync(process.execPath, [join(root, 'scripts/i18n-sheet.mjs'), ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
  });
const scratch = () => mkdtempSync(join(tmpdir(), 'fil-sheet-'));

function strings(node) {
  return Object.values(node).reduce(
    (count, value) => count + (typeof value === 'string' ? 1 : strings(value)),
    0,
  );
}

test('the sheet in the repository matches both dictionaries, one row per English string, each draft or reviewed', async () => {
  const csv = join(scratch(), 'sheet.csv');
  writeFileSync(csv, readFileSync(sheet));
  run('export', '--csv', csv);
  assert.equal(readFileSync(csv, 'utf8'), readFileSync(sheet, 'utf8'));

  const { en } = await import(join(root, 'src/i18n/en.ts'));
  const [, ...rows] = parseCsv(readFileSync(sheet, 'utf8').replace(/^\uFEFF/, ''));
  assert.equal(rows.length, strings(en));
  assert.deepEqual(
    rows.filter((row) => !['draft', 'reviewed'].includes(row[3])).map((row) => row[0]),
    [],
  );
});

test('rows the reviewer marked reviewed import and keep their status on the next export', () => {
  const dir = scratch();
  const csv = join(dir, 'sheet.csv');
  const out = join(dir, 'fil.ts');
  run('export', '--csv', csv);
  writeFileSync(
    csv,
    readFileSync(csv, 'utf8')
      .replace('common.back,Back,Bumalik,draft,', 'common.back,Back,Bumalik,reviewed,')
      .replace(
        'common.tryAgain,Try again,Subukan ulit,draft,',
        'common.tryAgain,Try again,Ulitin,reviewed,',
      ),
  );
  run('import', '--csv', csv, '--fil', out);
  assert.match(readFileSync(out, 'utf8'), /tryAgain: 'Ulitin',/);
  run('export', '--csv', csv, '--fil', out);
  const after = readFileSync(csv, 'utf8');
  assert.match(after, /\ncommon\.back,Back,Bumalik,reviewed,\n/);
  assert.match(after, /\ncommon\.tryAgain,Try again,Ulitin,reviewed,\n/);
});

test('exporting and importing gives back the dictionary to the character', () => {
  const dir = scratch();
  run('export', '--csv', join(dir, 'sheet.csv'));
  run('import', '--csv', join(dir, 'sheet.csv'), '--fil', join(dir, 'fil.ts'));
  assert.equal(readFileSync(join(dir, 'fil.ts'), 'utf8'), readFileSync(dictionary, 'utf8'));
});

test('a reviewer’s edit with quotes, commas and a line break comes into the dictionary', () => {
  const dir = scratch();
  const csv = join(dir, 'sheet.csv');
  const out = join(dir, 'fil.ts');
  run('export', '--csv', csv);
  const edited = readFileSync(csv, 'utf8').replace(
    'common.back,Back,Bumalik,draft,',
    'common.back,Back,"Balik, ""sige""\nna",reviewed,"Mas maikli, sabi ng reviewer"',
  );
  writeFileSync(csv, edited);
  run('import', '--csv', csv, '--fil', out);
  assert.match(readFileSync(out, 'utf8'), /back: 'Balik, "sige"\\nna',/);

  run('export', '--csv', csv, '--fil', out);
  assert.match(
    readFileSync(csv, 'utf8'),
    /\ncommon\.back,Back,"Balik, ""sige""\nna",reviewed,"Mas maikli, sabi ng reviewer"\n/,
  );
});

test('a sheet with an unknown status, a stray key or a missing row is refused', () => {
  const dir = scratch();
  const csv = join(dir, 'sheet.csv');
  const out = join(dir, 'fil.ts');
  run('export', '--csv', csv);
  const good = readFileSync(csv, 'utf8');

  writeFileSync(
    csv,
    good.replace('common.back,Back,Bumalik,draft,', 'common.back,Back,Bumalik,done,'),
  );
  assert.throws(() => run('import', '--csv', csv, '--fil', out), /use draft or reviewed/);

  writeFileSync(csv, `${good}common.nope,No,Hindi,draft,\n`);
  assert.throws(
    () => run('import', '--csv', csv, '--fil', out),
    /"common\.nope" is not an English key/,
  );

  writeFileSync(csv, good.replace('common.back,Back,Bumalik,draft,\n', ''));
  assert.throws(() => run('import', '--csv', csv, '--fil', out), /no row for: common\.back/);
});

test('no cell starts with a formula character; the sheet escapes it and the import takes it back', () => {
  const rows = parseCsv(readFileSync(sheet, 'utf8').replace(/^\uFEFF/, ''));
  const risky = rows.flat().filter((value) => /^[=+\-@\t\r]/.test(value));
  assert.deepEqual(risky, []);
  assert.ok(
    rows.some((row) => row[0] === 'phone.prefix' && row[1] === "'+63" && row[2] === "'+63"),
  );

  const dir = scratch();
  const csv = join(dir, 'sheet.csv');
  const out = join(dir, 'fil.ts');
  run('export', '--csv', csv);
  writeFileSync(
    csv,
    readFileSync(csv, 'utf8').replace(
      'common.back,Back,Bumalik,draft,',
      "common.back,Back,'=Bumalik,draft,",
    ),
  );
  run('import', '--csv', csv, '--fil', out);
  assert.match(readFileSync(out, 'utf8'), /back: '=Bumalik',/);
  assert.match(readFileSync(out, 'utf8'), /prefix: '\+63',/);
});
