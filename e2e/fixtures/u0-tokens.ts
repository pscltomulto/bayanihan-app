export type Token = { light: string; dark: string };

// Transcribed from the u0-foundation.html Tokens table; --scrim and --map-* are not in the
// table and come from u0's shared phone-frame variables.
export const u0Tokens: Record<string, Token> = {
  '--bg': { light: '#FAFAF9', dark: '#0C0A09' },
  '--card': { light: '#FFFFFF', dark: '#1C1917' },
  '--fg': { light: '#1C1917', dark: '#F5F5F4' },
  '--muted': { light: '#57534E', dark: '#A8A29E' },
  '--line': { light: '#E7E5E4', dark: '#292524' },
  '--line-strong': { light: '#8A847F', dark: '#78716C' },
  '--focus': { light: '#0F766E', dark: '#2DD4BF' },
  '--soft': { light: '#F5F5F4', dark: '#292524' },
  '--pri': { light: '#0F766E', dark: '#2DD4BF' },
  '--pri-fg': { light: '#FFFFFF', dark: '#042F2E' },
  '--pri-soft': { light: '#CCFBF1', dark: '#134E4A' },
  '--pri-ink': { light: '#115E59', dark: '#5EEAD4' },
  '--ok': { light: '#15803D', dark: '#4ADE80' },
  '--ok-soft': { light: '#DCFCE7', dark: '#052E16' },
  '--ok-ink': { light: '#166534', dark: '#4ADE80' },
  '--on-ok': { light: '#FFFFFF', dark: '#052E16' },
  '--warn': { light: '#B45309', dark: '#FBBF24' },
  '--warn-soft': { light: '#FEF3C7', dark: '#451A03' },
  '--warn-ink': { light: '#92400E', dark: '#FBBF24' },
  '--bad': { light: '#B91C1C', dark: '#F87171' },
  '--bad-fg': { light: '#FFFFFF', dark: '#0C0A09' },
  '--bad-soft': { light: '#FEE2E2', dark: '#450A0A' },
  '--bad-ink': { light: '#B91C1C', dark: '#F87171' },
  '--scrim': { light: 'rgba(12, 10, 9, 0.45)', dark: 'rgba(0, 0, 0, 0.6)' },
  '--map-land': { light: '#EFEDEA', dark: '#1C1917' },
  '--map-road': { light: '#FFFFFF', dark: '#3A3532' },
  '--map-sea': { light: '#CFE7EA', dark: '#0E2A2C' },
};
