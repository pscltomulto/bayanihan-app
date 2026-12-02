// What the device keeps between visits: whether it was signed in, and the person's own number for the sign-in field.
const signedInKey = 'bayanihan.signed-in';
const phoneKey = 'bayanihan.phone';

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

export function forgetDevice() {
  write(signedInKey, null);
  write(phoneKey, null);
}
