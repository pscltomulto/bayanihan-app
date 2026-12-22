// The one place the app host's response headers are written. scripts/render-nginx.mjs puts them
// into the nginx config and e2e/headers.spec.ts expects them exactly.

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
const oneDay = 86400;

// A value goes into a quoted nginx header, so it must be one exact origin and nothing that nginx or a
// policy would read as more: no wildcard, path, quote, variable, separator or space.
function origin(name, value, secure, { tls }) {
  const refuse = (why) => new Error(`${name} ${why}, not ${JSON.stringify(value)}`);
  if (/[\s"'$;*,\\]/.test(value)) throw refuse('must be one plain origin');
  let url;
  try {
    url = new URL(value);
  } catch {
    throw refuse('must be an origin');
  }
  if (url.origin !== value) throw refuse('must be an exact origin, with no path or trailing slash');
  const plain = { 'https:': 'http:', 'wss:': 'ws:' }[secure];
  if (url.protocol === secure) return url.origin;
  // Plain HTTP only for the local and CI checks, which serve this machine without TLS.
  if (url.protocol === plain && !tls && loopback.has(url.hostname)) return url.origin;
  throw refuse(`must use ${secure}//`);
}

export function settingsFromEnv(env = process.env) {
  const required = ['API_ORIGIN', 'REVERB_ORIGIN', 'PHOTO_ORIGIN'];
  const missing = required.filter((name) => !env[name]);
  if (missing.length > 0) throw new Error(`Missing ${missing.join(', ')}`);
  const tls = env.TLS !== 'off';
  const raw = env.HSTS_MAX_AGE?.trim() || String(oneDay);
  const hsts = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(hsts)) throw new Error('HSTS_MAX_AGE must be whole seconds');
  if (tls && hsts < oneDay) throw new Error(`HSTS_MAX_AGE must be at least ${oneDay} under TLS`);
  return {
    apiOrigin: origin('API_ORIGIN', env.API_ORIGIN, 'https:', { tls }),
    reverbOrigin: origin('REVERB_ORIGIN', env.REVERB_ORIGIN, 'wss:', { tls }),
    photoOrigin: origin('PHOTO_ORIGIN', env.PHOTO_ORIGIN, 'https:', { tls }),
    hstsMaxAge: hsts,
  };
}

export function contentSecurityPolicy({ apiOrigin, reverbOrigin, photoOrigin }) {
  return [
    "default-src 'self'",
    "script-src 'self'",
    // Radix injects <style> elements to lock scrolling behind dialogs; scripts never get unsafe-inline.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${photoOrigin}`,
    // Vite inlines the smallest font subset into the CSS as a data: URL.
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin} ${reverbOrigin} https://tiles.openfreemap.org`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

export function securityHeaders(settings) {
  return {
    'Content-Security-Policy': contentSecurityPolicy(settings),
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Strict-Transport-Security': `max-age=${settings.hstsMaxAge}`,
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}

export const cacheControl = {
  // A new service worker, shell or manifest must be seen on the next visit.
  fresh: 'no-cache',
  // Built files carry a content hash in their name, so they never change.
  hashed: 'public, max-age=31536000, immutable',
};
