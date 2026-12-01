import { readFileSync } from 'node:fs';

export type Splash = { width: number; height: number; ratio: number };

export const splashScreens = JSON.parse(
  readFileSync(new URL('../../scripts/icons/splash.json', import.meta.url), 'utf8'),
) as Splash[];
