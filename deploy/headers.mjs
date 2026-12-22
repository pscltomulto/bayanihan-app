// The one place the app host's response headers are written. scripts/render-nginx.mjs puts them
// into the nginx config and e2e/headers.spec.ts expects them exactly.

const origin = (name, value, schemes) => {
  const url = new URL(value);
  if (!schemes.includes(url.protocol)) {
    throw new Error(`${name} must use ${schemes.join(' or ')}, not ${url.protocol}`);
  }
  return url.origin;
};

export function settingsFromEnv(env = process.env) {
  const required = ['API_ORIGIN', 'REVERB_ORIGIN', 'PHOTO_ORIGIN'];
  const missing = required.filter((name) => !env[name]);
  if (missing.length > 0) throw new Error(`Missing ${missing.join(', ')}`);
  const hsts = Number(env.HSTS_MAX_AGE ?? 86400);
  if (!Number.isInteger(hsts) || hsts < 0) throw new Error('HSTS_MAX_AGE must be whole seconds');
  return {
    apiOrigin: origin('API_ORIGIN', env.API_ORIGIN, ['https:', 'http:']),
    reverbOrigin: origin('REVERB_ORIGIN', env.REVERB_ORIGIN, ['wss:', 'ws:']),
    photoOrigin: origin('PHOTO_ORIGIN', env.PHOTO_ORIGIN, ['https:', 'http:']),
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
