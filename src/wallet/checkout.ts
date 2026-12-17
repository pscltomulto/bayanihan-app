const localHosts = ['localhost', '127.0.0.1', '[::1]'];

// The payment page is opened only from the API's answer, and only over https (plain http on this machine).
export function safeCheckoutUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return url.href;
    const local =
      localHosts.includes(url.hostname) ||
      url.hostname.endsWith('.localhost') ||
      url.hostname.endsWith('.test');
    return url.protocol === 'http:' && local ? url.href : null;
  } catch {
    return null;
  }
}

// Opened by the tap itself, before the request, so the pop-up blocker lets it through.
export function openBlankWindow() {
  try {
    const opened = window.open('', '_blank');
    if (opened) opened.opener = null;
    return opened;
  } catch {
    return null;
  }
}
