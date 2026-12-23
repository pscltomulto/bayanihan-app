// Which hashed files on the host belong to no recent release. Each deploy records the files its build
// names; a file named by neither of the last two releases is stale. File times can't tell, because
// rsync -a keeps the build's own times, so a live file can be older than any cut-off.
// Release ids sort by time, so give each one a time first: $(date -u +%Y%m%dT%H%M%S)-<commit>.
//   node scripts/prune-assets.mjs record --id <release> [--assets dist/assets] [--releases deploy/out/releases]
//   ssh <host> ls <assets> | node scripts/prune-assets.mjs prune [--releases deploy/out/releases]
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const plainName = /^[\w.-]+$/;
const keep = 2;

export function record(assets, releases, id) {
  if (!plainName.test(id)) throw new Error(`"${id}" is not a release id (letters, digits, . _ -)`);
  mkdirSync(releases, { recursive: true });
  const names = readdirSync(assets).sort();
  writeFileSync(join(releases, `${id}.txt`), `${names.join('\n')}\n`);
  return names;
}

export function stale(onHost, releases) {
  let recorded = [];
  try {
    recorded = readdirSync(releases).filter((name) => name.endsWith('.txt'));
  } catch {
    // No folder yet is the same as no release.
  }
  if (recorded.length === 0)
    throw new Error(`No release recorded in ${releases}; nothing is pruned.`);
  const kept = new Set(
    recorded
      .sort()
      .slice(-keep)
      .flatMap((name) => readFileSync(join(releases, name), 'utf8').split('\n'))
      .filter(Boolean),
  );
  for (const name of onHost) {
    if (!plainName.test(name)) throw new Error(`"${name}" is not a built file name`);
  }
  return onHost.filter((name) => !kept.has(name)).sort();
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
    const listing = readFileSync(0, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const names = stale(listing, values.releases);
    if (names.length > 0) process.stdout.write(`${names.join('\n')}\n`);
  } else {
    console.error('Usage: prune-assets.mjs record --id <release> | prune < listing');
    process.exitCode = 1;
  }
}
