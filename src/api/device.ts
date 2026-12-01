const key = 'bayanihan.device';
let memory: string | null = null;

export function deviceId() {
  try {
    const stored = localStorage.getItem(key);
    if (stored && stored.length >= 8 && stored.length <= 100) return stored;
    const fresh = crypto.randomUUID();
    localStorage.setItem(key, fresh);
    return fresh;
  } catch {
    memory ??= crypto.randomUUID();
    return memory;
  }
}
