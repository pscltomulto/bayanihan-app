const localHost = /^(localhost|127\.0\.0\.1|\[?::1\]?|.+\.localhost|.+\.test)$/;

// No build, whatever its mode, may send chat over plain ws:// to a real server; local test builds may.
export function reverbBuildProblem(env: Record<string, string | undefined>) {
  if (!env.VITE_REVERB_KEY || env.VITE_REVERB_SCHEME !== 'http') return null;
  if (localHost.test(env.VITE_REVERB_HOST ?? '')) return null;
  return 'VITE_REVERB_SCHEME=http is only for local builds; a build for a real host must use https.';
}
