import assert from 'node:assert/strict';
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

test('under TLS: IPv4 and IPv6 on 443, TLS 1.2 and 1.3 only, and port 80 sends to https', async () => {
  const { render } = await import('./render-nginx.mjs');
  const conf = render(site);
  assert.match(conf, /^ {4}listen 443 ssl;$/m);
  assert.match(conf, /^ {4}listen \[::\]:443 ssl;$/m);
  assert.match(conf, /^ {4}ssl_protocols TLSv1\.2 TLSv1\.3;$/m);
  const redirect = conf.slice(0, conf.indexOf('listen 443'));
  assert.match(redirect, /listen 80;/);
  assert.match(redirect, /listen \[::\]:80;/);
  assert.match(redirect, /server_name app\.example\.ph;/);
  assert.match(redirect, /return 301 https:\/\/\$host\$request_uri;/);
});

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

test('a missing file at the root and any /api/ address are 404s, never the app shell', async () => {
  const { render } = await import('./render-nginx.mjs');
  const conf = render(site);
  assert.match(
    conf,
    /location ~ \^\/\[\^\/\]\+\\\.\(\?:m\?js\|css\|map\)\$ \{\n(?:\s*add_header [^\n]*\n)+\s*try_files \$uri @missing;\n\s*\}/,
  );
  assert.match(
    conf,
    /location \^~ \/api\/ \{\n\s*types \{ \}\n\s*default_type text\/plain;\n(?:\s*add_header [^\n]*\n)+\s*return 404 [^\n]*\n\s*\}/,
  );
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
