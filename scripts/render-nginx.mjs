// Renders deploy/nginx/app.conf.template into an nginx server block.
//   API_ORIGIN=https://api.example.ph REVERB_ORIGIN=wss://api.example.ph PHOTO_ORIGIN=https://api.example.ph \
//   SERVER_NAME=app.example.ph ROOT=/var/www/bayanihan-app/dist node scripts/render-nginx.mjs [--out deploy/out/app.conf]
// TLS=off and LISTEN=<port> serve plain HTTP, for the local and CI checks only.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cacheControl, securityHeaders, settingsFromEnv } from '../deploy/headers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const template = resolve(here, '../deploy/nginx/app.conf.template');

function addHeaders(headers, indent) {
  return Object.entries(headers)
    .map(([name, value]) => `${indent}add_header ${name} "${value}" always;`)
    .join('\n');
}

export function render(env = process.env) {
  const settings = settingsFromEnv(env);
  const serverName = env.SERVER_NAME;
  const root = env.ROOT;
  if (!serverName || !root) throw new Error('Missing SERVER_NAME or ROOT');
  if (!/^[a-z0-9.-]+$/i.test(serverName)) throw new Error('SERVER_NAME must be a host name');
  if (/["';\s]/.test(root)) throw new Error('ROOT must be a plain path');
  const tls = env.TLS !== 'off';
  const security = securityHeaders(settings);
  const block = (cache) => (indent) => addHeaders({ 'Cache-Control': cache, ...security }, indent);
  const fresh = block(cacheControl.fresh);
  const hashed = block(cacheControl.hashed);

  return readFileSync(template, 'utf8')
    .replace(
      '{{REDIRECT}}',
      tls
        ? [
            'server {',
            '    listen 80;',
            '    listen [::]:80;',
            `    server_name ${serverName};`,
            '    server_tokens off;',
            '    return 301 https://$host$request_uri;',
            '}',
            '',
          ].join('\n')
        : '',
    )
    .replace(
      '{{LISTEN}}',
      tls
        ? 'listen 443 ssl;\n    listen [::]:443 ssl;\n    http2 on;'
        : `listen ${Number(env.LISTEN ?? 4180)};`,
    )
    .replace(
      '{{TLS}}',
      tls
        ? [
            `    ssl_certificate /etc/letsencrypt/live/${serverName}/fullchain.pem;`,
            `    ssl_certificate_key /etc/letsencrypt/live/${serverName}/privkey.pem;`,
            '    ssl_protocols TLSv1.2 TLSv1.3;',
          ].join('\n')
        : '',
    )
    .replace('{{SERVER_NAME}}', serverName)
    .replace('{{ROOT}}', root)
    .replace(/^( *)\{\{FRESH\}\}$/gm, (_, indent) => fresh(indent))
    .replace(/^( *)\{\{HASHED\}\}$/gm, (_, indent) => hashed(indent));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--out');
  const out = resolve(at > 0 ? process.argv[at + 1] : 'deploy/out/app.conf');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, render());
  console.log(`Wrote ${out}`);
}
