const localHost = /^(localhost|127\.0\.0\.1|\[?::1\]?|.+\.localhost|.+\.test)$/;

// A phone build must not send chat over plain ws:// to a real server; local test builds may.
export function reverbBuildProblem(env: Record<string, string | undefined>) {
  if (!env.VITE_REVERB_KEY || env.VITE_REVERB_SCHEME !== 'http') return null;
  if (localHost.test(env.VITE_REVERB_HOST ?? '')) return null;
  return 'VITE_REVERB_SCHEME=http is only for local builds; a production build must use https.';
}
