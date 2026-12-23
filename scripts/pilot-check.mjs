// Refuses a production build that is not ready for the pilot. npm run build:pilot runs it before
// building; npm run build:staging with --mode staging --allow-draft.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { parseCsv } from './csv.mjs';

const deploySettings = new Set(['API_ORIGIN', 'REVERB_ORIGIN', 'PHOTO_ORIGIN', 'HSTS_MAX_AGE']);
const count = (n) => n.toLocaleString('en-US');

function strings(node) {
  return Object.values(node).flatMap((value) =>
    typeof value === 'string' ? [value] : strings(value),
  );
}

// The files vite build reads for a mode, later ones winning, and the shell over all of them (Vite's
// loadEnv), so the check judges the settings the build will actually use.
export function envFor(mode, dir, shell = process.env) {
  const files = ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`];
  const fromFiles = Object.assign(
    {},
    ...files
      .map((name) => join(dir, name))
      .filter((path) => existsSync(path))
      .map((path) => parseEnv(readFileSync(path, 'utf8'))),
  );
  return { ...fromFiles, ...shell };
}

export function pilotProblems({ env, en, fil, sheet, allowDraft = false }) {
  const problems = [];

  const placeholders = [en, fil].some(
    (dictionary) =>
      'pending' in (dictionary.legal ?? {}) ||
      strings(dictionary).some((text) => text.includes('[[')),
  );
  if (placeholders) {
    problems.push(
      'Legal texts: the Terms and Privacy notice are still placeholders (legal.pending or a [[marker]] in en or fil).',
    );
  }

  const [, ...rows] = parseCsv(sheet.replace(/^\uFEFF/, ''));
  const drafts = rows.filter((row) => row[3] !== 'reviewed').length;
  if (drafts > 0 && !allowDraft) {
    problems.push(
      `Filipino review: ${count(drafts)} of ${count(rows.length)} strings are draft in i18n/fil-review.csv.`,
    );
  }

  if (!env.VITE_SUPPORT_CONTACT?.trim()) {
    problems.push('VITE_SUPPORT_CONTACT: empty; Help and safety needs a real contact.');
  }
  if (!/^https:\/\//.test(env.VITE_API_URL ?? '')) {
    problems.push(`VITE_API_URL: "${env.VITE_API_URL ?? ''}" is not an https address.`);
  }
  const apiOrigin = URL.canParse(env.VITE_API_URL ?? '') ? new URL(env.VITE_API_URL).origin : null;
  if (!env.API_ORIGIN) {
    problems.push(
      'API_ORIGIN: empty; it must name the API the headers allow (deploy/headers.mjs).',
    );
  } else if (apiOrigin !== env.API_ORIGIN) {
    problems.push(
      `API_ORIGIN: "${env.API_ORIGIN}" is not the origin of VITE_API_URL, so the policy would block every call.`,
    );
  }
  // Photo addresses come from the API's answers, so the build has no photo host of its own to compare;
  // the policy can only be held to one exact https origin.
  if (!env.PHOTO_ORIGIN) {
    problems.push('PHOTO_ORIGIN: empty; it must name the host the API serves photos from.');
  } else if (
    !URL.canParse(env.PHOTO_ORIGIN) ||
    new URL(env.PHOTO_ORIGIN).origin !== env.PHOTO_ORIGIN ||
    !env.PHOTO_ORIGIN.startsWith('https://')
  ) {
    problems.push(`PHOTO_ORIGIN: "${env.PHOTO_ORIGIN}" is not one exact https origin.`);
  }
  if (env.VITE_I18N_REPORT) {
    problems.push('VITE_I18N_REPORT: set; a test build shows key names instead of English.');
  }
  if (!env.VITE_REVERB_KEY) {
    problems.push('VITE_REVERB_KEY: empty; live chat would fall back to checking every 15 s.');
  } else if (env.VITE_REVERB_SCHEME !== 'https') {
    problems.push('VITE_REVERB_SCHEME: must be https, so chat runs over wss.');
  }
  if (env.VITE_REVERB_KEY && env.VITE_REVERB_HOST && env.VITE_REVERB_SCHEME === 'https') {
    // The address src/realtime/config.ts opens, with the port it falls back to.
    const socket = new URL(`wss://${env.VITE_REVERB_HOST}:${Number(env.VITE_REVERB_PORT) || 443}`)
      .origin;
    if (env.REVERB_ORIGIN !== socket) {
      problems.push(
        `REVERB_ORIGIN: "${env.REVERB_ORIGIN ?? ''}" is not ${socket}, where the app opens its socket, so the policy would block chat.`,
      );
    }
  }
  // vite build expands $NAME and ${NAME} in its env files, so what it would build is not what is read here.
  const expanded = Object.keys(env).filter(
    (name) =>
      (name.startsWith('VITE_') || deploySettings.has(name)) && String(env[name]).includes('$'),
  );
  return [
    ...problems.filter((problem) => !expanded.includes(problem.split(':')[0])),
    ...expanded.map(
      (name) =>
        `${name}: contains "$", which vite build would expand; write the value out in full.`,
    ),
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { en } = await import('../src/i18n/en.ts');
  const { fil } = await import('../src/i18n/fil.ts');
  const at = process.argv.indexOf('--mode');
  const mode = at > 0 ? process.argv[at + 1] : 'production';
  const problems = pilotProblems({
    env: envFor(mode, fileURLToPath(new URL('..', import.meta.url))),
    en,
    fil,
    sheet: readFileSync(new URL('../i18n/fil-review.csv', import.meta.url), 'utf8'),
    allowDraft: process.argv.includes('--allow-draft'),
  });
  if (problems.length > 0) {
    console.error(
      `Not ready for the pilot:\n${problems.map((problem) => `- ${problem}`).join('\n')}`,
    );
    process.exitCode = 1;
  } else {
    console.log('Ready for the pilot.');
  }
}
