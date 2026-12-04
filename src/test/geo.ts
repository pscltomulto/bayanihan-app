import { vi } from 'vitest';

export type GeoAnswer =
  { latitude: number; longitude: number; accuracy: number } | { code: 1 | 2 | 3 } | 'never';

// jsdom has no navigator.geolocation; each test says what the browser would answer.
export function mockGeolocation(answer: GeoAnswer) {
  const getCurrentPosition = vi.fn(
    (
      ...[success, failure]: [PositionCallback, (PositionErrorCallback | null)?, PositionOptions?]
    ) => {
      if (answer === 'never') return;
      setTimeout(() => {
        if ('code' in answer) {
          failure?.({
            code: answer.code,
            message: 'refused',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          });
        } else {
          success({
            coords: {
              ...answer,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: Date.now(),
          } as GeolocationPosition);
        }
      }, 0);
    },
  );
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() },
  });
  return getCurrentPosition;
}

export function removeGeolocation() {
  Reflect.deleteProperty(navigator, 'geolocation');
}
