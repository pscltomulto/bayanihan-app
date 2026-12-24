import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { settingsFromEnv } from '../deploy/headers.mjs';

const production = {
  API_ORIGIN: 'https://api.example.ph',
  REVERB_ORIGIN: 'wss://ws.example.ph',
  PHOTO_ORIGIN: 'https://photos.example.ph',
};

test('production origins are exact https and wss origins', () => {
  const settings = settingsFromEnv(production);
  assert.equal(settings.apiOrigin, 'https://api.example.ph');
  assert.equal(settings.reverbOrigin, 'wss://ws.example.ph');
  assert.equal(settings.photoOrigin, 'https://photos.example.ph');
});

for (const [name, value] of [
  ['API_ORIGIN', 'http://api.example.ph'],
  ['REVERB_ORIGIN', 'ws://ws.example.ph'],
  ['API_ORIGIN', 'https://*.example.ph'],
  ['API_ORIGIN', 'https://api.example.ph/v1'],
  ['API_ORIGIN', 'https://api.example.ph/'],
  ['PHOTO_ORIGIN', 'https://photos.example.ph"; script-src *'],
  ['PHOTO_ORIGIN', 'https://photos.example.ph;'],
  ['PHOTO_ORIGIN', 'https://photos.example.ph https://evil.example'],
  ['API_ORIGIN', 'https://$host'],
  ['API_ORIGIN', ' https://api.example.ph'],
  ['REVERB_ORIGIN', 'https://ws.example.ph'],
]) {
  test(`${name}=${JSON.stringify(value)} is refused`, () => {
    assert.throws(() => settingsFromEnv({ ...production, [name]: value }), new RegExp(name));
  });
}

test('plain http and ws are allowed only for this machine, and only without TLS', () => {
  const local = {
    API_ORIGIN: 'http://localhost:8000',
    REVERB_ORIGIN: 'ws://127.0.0.1:8081',
    PHOTO_ORIGIN: 'http://localhost:8000',
  };
  assert.equal(settingsFromEnv({ ...local, TLS: 'off' }).apiOrigin, 'http://localhost:8000');
  assert.throws(() => settingsFromEnv(local), /API_ORIGIN/);
  assert.throws(
    () => settingsFromEnv({ ...local, TLS: 'off', API_ORIGIN: 'http://api.example.ph' }),
    /API_ORIGIN/,
  );
});

test('HSTS max-age defaults to one day, also when left empty', () => {
  assert.equal(settingsFromEnv(production).hstsMaxAge, 86400);
  assert.equal(settingsFromEnv({ ...production, HSTS_MAX_AGE: '' }).hstsMaxAge, 86400);
  assert.equal(settingsFromEnv({ ...production, HSTS_MAX_AGE: '31536000' }).hstsMaxAge, 31536000);
});

test('under TLS, an HSTS max-age under one day or not in whole seconds is refused', () => {
  for (const value of ['0', '3600', '86399', '1.5', 'a day', '-1']) {
    assert.throws(() => settingsFromEnv({ ...production, HSTS_MAX_AGE: value }), /HSTS_MAX_AGE/);
  }
});

const site = { ...production, SERVER_NAME: 'app.example.ph', ROOT: '/var/www/bayanihan-app/dist' };

test('under TLS: the default server on 443 for IPv4 and IPv6 with http2, TLS 1.2 and 1.3 only, and port 80 sends to https', async () => {
  const { render } = await import('./render-nginx.mjs');
  const conf = render(site);
  // The listen-parameter form of http2 is what Ubuntu 22.04 (nginx 1.18) and 24.04 (1.24) understand.
  assert.match(conf, /^ {4}listen 443 ssl http2 default_server;$/m);
  assert.match(conf, /^ {4}listen \[::\]:443 ssl http2 default_server;$/m);
  assert.doesNotMatch(conf, /http2 on;/);
  assert.match(conf, /^ {4}ssl_protocols TLSv1\.2 TLSv1\.3;$/m);
  const redirect = conf.slice(0, conf.indexOf('listen 443'));
  assert.match(redirect, /listen 80 default_server;/);
  assert.match(redirect, /listen \[::\]:80 default_server;/);
  assert.match(redirect, /server_name app\.example\.ph;/);
  assert.match(redirect, /return 301 https:\/\/app\.example\.ph\$request_uri;/);
  assert.doesNotMatch(conf, /\$host/);
});

const nginxBinary = process.env.NGINX ?? 'nginx';
const hasNginx = !spawnSync(nginxBinary, ['-v']).error;

// CI sets REQUIRE_NGINX so the check cannot be skipped there; locally it runs when nginx is installed.
test(
  'nginx accepts the TLS config, with a throwaway self-signed certificate',
  { skip: !hasNginx && !process.env.REQUIRE_NGINX && 'nginx is not installed' },
  async () => {
    const { render } = await import('./render-nginx.mjs');
    const prefix = mkdtempSync(join(tmpdir(), 'bayanihan-nginx-tls-'));
    try {
      for (const dir of ['logs', 'temp', 'dist']) mkdirSync(join(prefix, dir));
      const made = spawnSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-days',
          '1',
          '-subj',
          '/CN=app.example.ph',
          '-keyout',
          join(prefix, 'privkey.pem'),
          '-out',
          join(prefix, 'fullchain.pem'),
        ],
        { encoding: 'utf8' },
      );
      assert.equal(made.status, 0, made.stderr);
      // nginx -t binds its ports, and Linux refuses 80 and 443 to a non-root user. The render test pins those two.
      const server = render({ ...site, ROOT: join(prefix, 'dist') })
        .replaceAll('/etc/letsencrypt/live/app.example.ph/', `${prefix}/`)
        .replace(
          /^(\s*listen (?:\[::\]:)?)(80|443)\b/gm,
          (_, listen, port) => `${listen}${20000 + Number(port)}`,
        );
      assert.equal(server.match(/^\s*listen (?:\[::\]:)?20(?:080|443) /gm)?.length, 4);
      const version = spawnSync(nginxBinary, ['-V'], { encoding: 'utf8' });
      const confPath = /--conf-path=(\S+)/.exec(version.stderr)?.[1] ?? '/etc/nginx/nginx.conf';
      writeFileSync(
        join(prefix, 'nginx.conf'),
        `pid ${prefix}/nginx.pid;
error_log ${prefix}/logs/error.log warn;
events {}
http {
    include ${join(dirname(confPath), 'mime.types')};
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
      const checked = spawnSync(
        nginxBinary,
        [
          '-t',
          '-p',
          prefix,
          '-e',
          join(prefix, 'logs/error.log'),
          '-c',
          join(prefix, 'nginx.conf'),
        ],
        { encoding: 'utf8' },
      );
      assert.equal(checked.status, 0, checked.stderr);
      assert.match(checked.stderr, /test is successful/);
    } finally {
      rmSync(prefix, { recursive: true, force: true });
    }
  },
);

test('without TLS (local and CI checks): one plain port, no redirect, no TLS lines', async () => {
  const { render } = await import('./render-nginx.mjs');
  const conf = render({
    API_ORIGIN: 'http://localhost:8000',
    REVERB_ORIGIN: 'ws://localhost:8081',
    PHOTO_ORIGIN: 'http://localhost:8000',
    SERVER_NAME: 'localhost',
    ROOT: '/tmp/dist',
    TLS: 'off',
    LISTEN: '4180',
  });
  assert.match(conf, /^ {4}listen 127\.0\.0\.1:4180;$/m);
  assert.doesNotMatch(conf, /443|ssl_|return 301/);
});

test('a missing file at the root and any /api/ or /sanctum/ address are 404s, never the app shell', async () => {
  const { render } = await import('./render-nginx.mjs');
  const conf = render(site);
  assert.match(
    conf,
    /location ~ \^\/\[\^\/\]\+\\\.\(\?:m\?js\|css\|map\)\$ \{\n(?:\s*add_header [^\n]*\n)+\s*try_files \$uri @missing;\n\s*\}/,
  );
  for (const prefix of ['api', 'sanctum']) {
    assert.match(
      conf,
      new RegExp(
        `location \\^~ /${prefix}/ \\{\\n\\s*types \\{ \\}\\n\\s*default_type text/plain;\\n(?:\\s*add_header [^\\n]*\\n)+\\s*return 404 [^\\n]*\\n\\s*\\}`,
      ),
      prefix,
    );
  }
});

test('the local server takes only the named settings from the environment, with local defaults', async () => {
  const { localEnv } = await import('./render-nginx.mjs');
  const env = localEnv({
    PORT: '4199',
    HSTS_MAX_AGE: '600',
    SERVER_NAME: 'evil.example',
    ROOT: '/etc',
    TLS: 'on',
    LISTEN: '80',
    PATH: '/usr/bin',
  });
  assert.deepEqual(env, {
    API_ORIGIN: 'http://localhost:8000',
    REVERB_ORIGIN: 'ws://localhost:8081',
    PHOTO_ORIGIN: 'http://localhost:8000',
    HSTS_MAX_AGE: '600',
    SERVER_NAME: 'localhost',
    TLS: 'off',
    LISTEN: '4199',
  });
});
