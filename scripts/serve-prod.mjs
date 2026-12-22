// Serves dist/ through the system nginx with the production config, for the local and CI checks.
// Runs in the foreground with its own prefix directory and stops nginx when it is stopped.
//   node scripts/serve-prod.mjs            (port 4180, origins of the local API)
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from './render-nginx.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
if (!existsSync(join(root, 'index.html')))
  throw new Error('Build first: dist/index.html is missing');

const nginx = process.env.NGINX ?? 'nginx';
const version = spawnSync(nginx, ['-V'], { encoding: 'utf8' });
if (version.error) throw new Error(`${nginx} is not installed`);
const confPath = /--conf-path=(\S+)/.exec(version.stderr)?.[1] ?? '/etc/nginx/nginx.conf';
const mimeTypes = join(dirname(confPath), 'mime.types');

const prefix = mkdtempSync(join(tmpdir(), 'bayanihan-nginx-'));
for (const dir of ['logs', 'temp']) mkdirSync(join(prefix, dir));
const server = render({
  API_ORIGIN: 'http://localhost:8000',
  REVERB_ORIGIN: 'ws://localhost:8081',
  PHOTO_ORIGIN: 'http://localhost:8000',
  SERVER_NAME: 'localhost',
  ROOT: root,
  TLS: 'off',
  LISTEN: process.env.PORT ?? '4180',
  ...process.env,
});
writeFileSync(
  join(prefix, 'nginx.conf'),
  `worker_processes 1;
pid ${prefix}/nginx.pid;
error_log ${prefix}/logs/error.log warn;
events { worker_connections 256; }
http {
    include ${mimeTypes};
    default_type application/octet-stream;
    access_log off;
    client_body_temp_path ${prefix}/temp/body;
    proxy_temp_path ${prefix}/temp/proxy;
    fastcgi_temp_path ${prefix}/temp/fastcgi;
    uwsgi_temp_path ${prefix}/temp/uwsgi;
    scgi_temp_path ${prefix}/temp/scgi;
${server}
}
`,
);

// -e keeps a non-root nginx (CI) from trying the distro's error log before it reads this config.
const base = ['-p', prefix, '-e', join(prefix, 'logs/error.log'), '-c', join(prefix, 'nginx.conf')];
const args = [...base, '-g', 'daemon off;'];
const test = spawnSync(nginx, [...base, '-t'], { encoding: 'utf8' });
if (test.status !== 0) {
  rmSync(prefix, { recursive: true, force: true });
  throw new Error(`nginx -t failed:\n${test.stderr}`);
}

const child = spawn(nginx, args, { stdio: 'inherit' });
const stop = () => child.kill('SIGQUIT');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => {
  rmSync(prefix, { recursive: true, force: true });
  process.exit(code ?? 0);
});
console.log(`Serving ${root} through nginx on http://localhost:${process.env.PORT ?? '4180'}`);
