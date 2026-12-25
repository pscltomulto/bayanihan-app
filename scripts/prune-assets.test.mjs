import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { record, stale } from './prune-assets.mjs';

// What the host's index.html and sw.js say: the entry in one, the precache list in the other.
const page = (...names) =>
  names.map((name) => `<script src="/assets/${name}"></script>{url:"assets/${name}"}`).join('');

function releasesOf(dir, builds) {
  const releases = join(dir, 'releases');
  for (const [at, files] of builds) {
    const assets = join(dir, at);
    mkdirSync(assets);
    for (const name of files) writeFileSync(join(assets, name), name);
    record(assets, releases, at);
  }
  return releases;
}

const script = fileURLToPath(new URL('./prune-assets.mjs', import.meta.url));

test('only files that neither the live release nor the one before it names are stale', () => {
  const releases = releasesOf(mkdtempSync(join(tmpdir(), 'prune-')), [
    ['20261201T100000', ['index-a.js', 'map-a.js']],
    ['20261208T100000', ['index-b.js', 'map-a.js']],
    ['20261215T100000', ['index-c.js', 'map-a.js']],
  ]);
  // What the host holds: every release so far, plus a file no release made.
  const onHost = ['index-a.js', 'index-b.js', 'index-c.js', 'map-a.js', 'stray.js'];
  assert.deepEqual(stale(onHost, releases, page('index-c.js')), ['index-a.js', 'stray.js']);
});

test('the live release keeps every file it was built with, also those its pages do not name', () => {
  const releases = releasesOf(mkdtempSync(join(tmpdir(), 'prune-')), [
    ['20261201T100000', ['index-a.js', 'map-not-precached.js']],
  ]);
  const onHost = ['index-a.js', 'map-not-precached.js'];
  assert.deepEqual(stale(onHost, releases, page('index-a.js')), []);
});

test('builds recorded but never deployed do not push the live release out', () => {
  const releases = releasesOf(mkdtempSync(join(tmpdir(), 'prune-')), [
    ['20261201T100000', ['index-a.js']],
    ['20261208T100000', ['index-b.js']],
    ['20261215T100000', ['index-c.js']],
    ['20261216T100000', ['index-d.js']],
    ['20261217T100000', ['index-e.js']],
  ]);
  const onHost = ['index-a.js', 'index-b.js', 'index-c.js', 'index-d.js'];
  assert.deepEqual(stale(onHost, releases, page('index-c.js')), ['index-a.js']);
});

test('a live release this machine never recorded, or one it cannot read, prunes nothing', () => {
  const releases = releasesOf(mkdtempSync(join(tmpdir(), 'prune-')), [
    ['20261201T100000', ['index-a.js', 'shared.js']],
    ['20261208T100000', ['index-b.js', 'shared.js']],
  ]);
  const onHost = ['index-a.js', 'index-b.js', 'index-x.js', 'shared.js'];
  assert.throws(() => stale(onHost, releases, page('index-x.js', 'shared.js')), /not recorded/);
  assert.throws(() => stale(onHost, releases, ''), /name no built file/);
  assert.throws(() => stale(onHost, releases, '<h1>404 Not Found</h1>'), /name no built file/);
});

test('with no release recorded nothing is called stale, and odd names are refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prune-'));
  assert.throws(
    () => stale(['index-a.js'], join(dir, 'none'), page('index-a.js')),
    /No release recorded/,
  );
  const assets = join(dir, 'assets');
  mkdirSync(assets);
  writeFileSync(join(assets, 'index-a.js'), '');
  record(assets, join(dir, 'releases'), '20261201T100000');
  assert.throws(
    () => stale(['../index.html'], join(dir, 'releases'), page('index-a.js')),
    /not a built file name/,
  );
  assert.throws(() => record(assets, join(dir, 'releases'), 'x; rm'), /release id/);
});

test('the command reads the served pages and the listing together on stdin and prints the stale names, one per line', () => {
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
  const prune = (input) =>
    spawnSync(process.execPath, [script, 'prune', '--releases', releases], {
      input,
      encoding: 'utf8',
    });
  const listing = 'index-a.js\nindex-b.js\nindex-c.js\n';
  const served = page('index-c.js');
  assert.equal(prune(`${served}\n=== assets ===\n${listing}`).stdout, 'index-a.js\n');
  // The connection dropped before the listing, or only the listing came.
  for (const cut of [served, listing, `=== assets ===\n${listing}`, '']) {
    const refused = prune(cut);
    assert.notEqual(refused.status, 0);
    assert.equal(refused.stdout, '');
  }
});
