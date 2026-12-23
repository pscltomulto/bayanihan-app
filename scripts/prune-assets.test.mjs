import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { record, stale } from './prune-assets.mjs';

const script = fileURLToPath(new URL('./prune-assets.mjs', import.meta.url));

test('only files that neither of the last two releases names are stale', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prune-'));
  const releases = join(dir, 'releases');
  for (const [at, files] of [
    ['20261201T100000', ['index-a.js', 'map-a.js']],
    ['20261208T100000', ['index-b.js', 'map-a.js']],
    ['20261215T100000', ['index-c.js', 'map-a.js']],
  ]) {
    const assets = join(dir, at);
    mkdirSync(assets);
    for (const name of files) writeFileSync(join(assets, name), name);
    record(assets, releases, at);
  }
  // What the host holds: every release so far, plus a file no release made.
  const onHost = ['index-a.js', 'index-b.js', 'index-c.js', 'map-a.js', 'stray.js'];
  assert.deepEqual(stale(onHost, releases), ['index-a.js', 'stray.js']);
});

test('the live release keeps every file it names, whatever its age', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prune-'));
  const releases = join(dir, 'releases');
  const assets = join(dir, 'assets');
  mkdirSync(assets);
  for (const name of ['index-a.js', 'old-but-live.js']) writeFileSync(join(assets, name), name);
  record(assets, releases, '20261201T100000');
  assert.deepEqual(stale(['index-a.js', 'old-but-live.js'], releases), []);
});

test('with no release recorded nothing is called stale, and odd names are refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prune-'));
  assert.throws(() => stale(['index-a.js'], join(dir, 'none')), /No release recorded/);
  const assets = join(dir, 'assets');
  mkdirSync(assets);
  writeFileSync(join(assets, 'index-a.js'), '');
  record(assets, join(dir, 'releases'), '20261201T100000');
  assert.throws(() => stale(['../index.html'], join(dir, 'releases')), /not a built file name/);
  assert.throws(() => record(assets, join(dir, 'releases'), 'x; rm'), /release id/);
});

test('the command reads the host listing on stdin and prints the stale names, one per line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prune-'));
  const releases = join(dir, 'releases');
  for (const [at, file] of [
    ['20261201T100000', 'index-a.js'],
    ['20261208T100000', 'index-b.js'],
    ['20261215T100000', 'index-c.js'],
  ]) {
    const assets = join(dir, at);
    mkdirSync(assets);
    writeFileSync(join(assets, file), file);
    execFileSync(process.execPath, [
      script,
      'record',
      '--assets',
      assets,
      '--releases',
      releases,
      '--id',
      at,
    ]);
  }
  const out = execFileSync(process.execPath, [script, 'prune', '--releases', releases], {
    input: 'index-a.js\nindex-b.js\nindex-c.js\n',
    encoding: 'utf8',
  });
  assert.equal(out, 'index-a.js\n');
});
