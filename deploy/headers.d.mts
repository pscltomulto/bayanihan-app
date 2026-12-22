export type HeaderSettings = {
  apiOrigin: string;
  reverbOrigin: string;
  photoOrigin: string;
  hstsMaxAge: number;
};
export function settingsFromEnv(env?: Record<string, string | undefined>): HeaderSettings;
export function contentSecurityPolicy(settings: HeaderSettings): string;
export function securityHeaders(settings: HeaderSettings): Record<string, string>;
export const cacheControl: { fresh: string; hashed: string };
