import type { Resources } from './en';

type Partial2<T> = { [K in keyof T]?: T[K] extends object ? Partial2<T[K]> : T[K] };

// Only the Welcome strings drawn in the U1 mockup; everything else falls back to English until the translator's pass (I8).
export const fil: Partial2<Resources> = {
  language: { en: 'English', fil: 'Filipino' },
  welcome: {
    title: 'Tulong-tulong sa Dumaguete',
    subtitle: 'Mag-post ng maliit na gawain o kumita sa pagtulong sa kapitbahay.',
    continue: 'Magpatuloy gamit ang numero',
  },
};
