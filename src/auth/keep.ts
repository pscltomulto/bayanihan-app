// What the device keeps between visits: whether it was signed in, and the person's own number for the sign-in field.
const signedInKey = 'bayanihan.signed-in';
const phoneKey = 'bayanihan.phone';
const signedInAtKey = 'bayanihan.signed-in-at';
// A language chosen here but not yet saved to the account belongs to whoever chose it.
export const languageUnsyncedKey = 'bayanihan.language.unsynced';

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode: nothing is kept, which only costs the pre-filled number.
  }
}

export function wasSignedIn() {
  return read(signedInKey) === '1';
}

export function rememberSignedIn() {
  write(signedInKey, '1');
}

export function keptPhone() {
  const value = read(phoneKey);
  return value && /^9\d{9}$/.test(value) ? value : null;
}

export function keepPhone(digits: string) {
  write(phoneKey, digits);
}

// When this phone signed in, for Signed-in devices; the API keeps no list of sessions.
export function keepSignInTime(at = new Date()) {
  write(signedInAtKey, at.toISOString());
}

export function signInTime() {
  const value = read(signedInAtKey);
  return value && !Number.isNaN(Date.parse(value)) ? value : null;
}

export function forgetDevice() {
  write(signedInKey, null);
  write(phoneKey, null);
  write(signedInAtKey, null);
  write(languageUnsyncedKey, null);
}
