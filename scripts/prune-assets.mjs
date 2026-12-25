// Which hashed files on the host no recent release needs. Each deploy records the files its build names.
// The host's own index.html and sw.js say which recorded release is live; a file is stale when neither
// that release, the one before it, nor any later one names it. The two pages alone can't be the list:
// the map's files are not precached, so sw.js leaves them out. File times can't tell either, because
// rsync -a keeps the build's own times, so a live file can be older than any cut-off.
// Release ids sort by time, so give each one a time first: $(date -u +%Y%m%dT%H%M%S)-<commit>.
//   node scripts/prune-assets.mjs record --id <release> [--assets dist/assets] [--releases deploy/out/releases]
//   ssh <host> 'cd <root> && cat index.html sw.js && echo && echo "=== assets ===" && ls assets' |
//     node scripts/prune-assets.mjs prune [--releases deploy/out/releases]
// Pages and listing come from one read of the host, never from a saved file that an older release left.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const plainName = /^[\w.-]+$/;
const marker = '\n=== assets ===\n';

export function record(assets, releases, id) {
  if (!plainName.test(id)) throw new Error(`"${id}" is not a release id (letters, digits, . _ -)`);
  mkdirSync(releases, { recursive: true });
  const names = readdirSync(assets).sort();
  writeFileSync(join(releases, `${id}.txt`), `${names.join('\n')}\n`);
  return names;
}

export function stale(onHost, releases, livePages) {
  let recorded = [];
  try {
    recorded = readdirSync(releases).filter((name) => name.endsWith('.txt'));
  } catch {
    // No folder yet is the same as no release.
  }
  if (recorded.length === 0)
    throw new Error(`No release recorded in ${releases}; nothing is pruned.`);
  const live = [...livePages.matchAll(/\bassets\/([\w.-]+)/g)].map((match) => match[1]);
  if (live.length === 0)
    throw new Error('The live pages name no built file; nothing is pruned. Read them again.');
  const builds = recorded
    .sort()
    .map((name) => new Set(readFileSync(join(releases, name), 'utf8').split('\n').filter(Boolean)));
  const current = builds.findIndex((names) => live.every((name) => names.has(name)));
  if (current === -1)
    throw new Error(
      `The live release is not recorded in ${releases}; nothing is pruned. Prune from the machine that deployed it.`,
    );
  const kept = builds.slice(Math.max(0, current - 1));
  for (const name of onHost) {
    if (!plainName.test(name)) throw new Error(`"${name}" is not a built file name`);
  }
  return onHost.filter((name) => !kept.some((names) => names.has(name))).sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      assets: { type: 'string', default: 'dist/assets' },
      releases: { type: 'string', default: 'deploy/out/releases' },
      id: { type: 'string' },
    },
  });
  const [command] = positionals;
  if (command === 'record' && values.id) {
    const names = record(values.assets, values.releases, values.id);
    console.error(`Recorded ${names.length} files as release ${values.id}`);
  } else if (command === 'prune') {
    const [pages, listed] = readFileSync(0, 'utf8').split(marker);
    if (listed === undefined)
      throw new Error('The host was not read to the end; nothing is pruned. Run it again.');
    const listing = listed
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const names = stale(listing, values.releases, pages);
    if (names.length > 0) process.stdout.write(`${names.join('\n')}\n`);
  } else {
    console.error('Usage: prune-assets.mjs record --id <release> | prune < pages and listing');
    process.exitCode = 1;
  }
}
