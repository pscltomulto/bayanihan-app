// Refuses a production build that is not ready for the pilot. npm run build:pilot runs it with
// .env.production before building; npm run build:staging with .env.staging and --allow-draft.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './csv.mjs';

const count = (n) => n.toLocaleString('en-US');

function strings(node) {
  return Object.values(node).flatMap((value) =>
    typeof value === 'string' ? [value] : strings(value),
  );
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
  if (env.VITE_I18N_REPORT) {
    problems.push('VITE_I18N_REPORT: set; a test build shows key names instead of English.');
  }
  if (!env.VITE_REVERB_KEY) {
    problems.push('VITE_REVERB_KEY: empty; live chat would fall back to checking every 15 s.');
  } else if (env.VITE_REVERB_SCHEME !== 'https') {
    problems.push('VITE_REVERB_SCHEME: must be https, so chat runs over wss.');
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { en } = await import('../src/i18n/en.ts');
  const { fil } = await import('../src/i18n/fil.ts');
  const problems = pilotProblems({
    env: process.env,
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
