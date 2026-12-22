import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import prettier from 'prettier';

const root = new URL('../', import.meta.url);
const usage = `Usage: node scripts/i18n-sheet.mjs export|import [--csv i18n/fil-review.csv] [--fil src/i18n/fil.ts]

  export  writes every English string with its Filipino draft to the sheet; a row keeps its
          status and note while its Filipino text is unchanged, and goes back to "draft" when it changes.
  import  writes the sheet's Filipino column back into the dictionary.`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    csv: { type: 'string', default: 'i18n/fil-review.csv' },
    fil: { type: 'string', default: 'src/i18n/fil.ts' },
  },
});
const [command] = positionals;
const csvPath = new URL(values.csv, root);
const filPath = new URL(values.fil, root);
const header = ['key', 'en', 'fil', 'status', 'note'];
const statuses = new Set(['draft', 'reviewed']);

function flatten(node, path = []) {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[[...path, key].join('.'), value]]
      : flatten(value, [...path, key]),
  );
}

function cell(value) {
  return /[",\n\r]|^\s|\s$/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('The sheet ends inside a quoted cell.');
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

async function readSheet() {
  const [first, ...rows] = parseCsv((await readFile(csvPath, 'utf8')).replace(/^\uFEFF/, ''));
  if (first?.join(',') !== header.join(',')) {
    throw new Error(`The sheet's first row must be: ${header.join(',')}`);
  }
  return rows.map((row, i) => {
    if (row.length !== header.length)
      throw new Error(`Row ${i + 2} has ${row.length} cells, not 5.`);
    return Object.fromEntries(header.map((name, j) => [name, row[j]]));
  });
}

function source(english, filipino) {
  const walk = (node, path, indent) => {
    const lines = Object.entries(node).map(([key, value]) => {
      const name = /^[A-Za-z_$][\w$]*$/.test(key) ? key : `'${key}'`;
      const here = [...path, key];
      const text =
        typeof value === 'string'
          ? JSON.stringify(filipino.get(here.join('.')))
          : walk(value, here, `${indent}  `);
      return `${indent}  ${name}: ${text},`;
    });
    return `{\n${lines.join('\n')}\n${indent}}`;
  };
  return `import type { Resources } from './en';\n\n// Every string is a draft awaiting the native reviewer; its status lives in i18n/fil-review.csv, not here.\nexport const fil: Resources = ${walk(english, [], '')};\n`;
}

const { en } = await import(new URL('src/i18n/en.ts', root).href);
const english = flatten(en);

if (command === 'export') {
  const { fil } = await import(filPath.href);
  const filipino = new Map(flatten(fil));
  const before = existsSync(csvPath)
    ? new Map((await readSheet()).map((row) => [row.key, row]))
    : new Map();
  const lines = english.map(([key, text]) => {
    const draft = filipino.get(key) ?? '';
    const old = before.get(key);
    const kept = old && old.fil === draft;
    return [key, text, draft, kept ? old.status : 'draft', kept ? old.note : '']
      .map(cell)
      .join(',');
  });
  await writeFile(csvPath, `\uFEFF${[header.join(','), ...lines].join('\n')}\n`);
  console.log(`${lines.length} strings written to ${values.csv}`);
} else if (command === 'import') {
  const rows = await readSheet();
  const known = new Set(english.map(([key]) => key));
  const filipino = new Map();
  for (const row of rows) {
    if (!known.has(row.key)) throw new Error(`"${row.key}" is not an English key.`);
    if (filipino.has(row.key)) throw new Error(`"${row.key}" appears twice.`);
    if (!statuses.has(row.status))
      throw new Error(`"${row.key}" has status "${row.status}"; use draft or reviewed.`);
    filipino.set(row.key, row.fil);
  }
  const missing = english.filter(([key]) => !filipino.has(key)).map(([key]) => key);
  if (missing.length) throw new Error(`The sheet has no row for: ${missing.join(', ')}`);
  const options = await prettier.resolveConfig(new URL('src/i18n/fil.ts', root));
  await writeFile(
    filPath,
    await prettier.format(source(en, filipino), { ...options, filepath: filPath.pathname }),
  );
  console.log(`${rows.length} strings written to ${values.fil}`);
} else {
  console.error(usage);
  process.exitCode = 1;
}
