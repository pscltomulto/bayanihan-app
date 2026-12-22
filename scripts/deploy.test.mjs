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
