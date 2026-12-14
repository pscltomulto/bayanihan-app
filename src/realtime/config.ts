export type ReverbConfig = { key: string; host: string; port: number; scheme: 'http' | 'https' };

// Without a key the app never opens a socket and every screen checks for news every 15 s instead.
export function reverbConfig(): ReverbConfig | null {
  const env = import.meta.env;
  if (!env.VITE_REVERB_KEY || !env.VITE_REVERB_HOST) return null;
  const scheme = env.VITE_REVERB_SCHEME === 'http' ? 'http' : 'https';
  return {
    key: env.VITE_REVERB_KEY,
    host: env.VITE_REVERB_HOST,
    port: Number(env.VITE_REVERB_PORT) || (scheme === 'https' ? 443 : 80),
    scheme,
  };
}
