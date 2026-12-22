import i18next from 'i18next';

// Dumaguete's time, whatever the phone's zone: the API sends UTC.
const zone = 'Asia/Manila';

// English keeps the shapes drawn in the designs ("27 Nov", "9:41 AM"); Filipino uses its own locale.
// Read from i18next itself, not '@/i18n', so formatting never starts a second i18n instance.
export function locale(english: string) {
  return i18next.language === 'fil' ? 'fil-PH' : english;
}

export function dayMonth(iso: string) {
  return new Intl.DateTimeFormat(locale('en-GB'), {
    day: 'numeric',
    month: 'short',
    timeZone: zone,
  }).format(new Date(iso));
}

export function clock(value: string | number) {
  return new Intl.DateTimeFormat(locale('en-US'), {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
  }).format(new Date(value));
}

export function monthYear(iso: string) {
  return new Intl.DateTimeFormat(locale('en-GB'), {
    month: 'short',
    year: 'numeric',
    timeZone: zone,
  }).format(new Date(iso));
}

export function sentAt(iso: string) {
  return `${dayMonth(iso)}, ${clock(iso)}`;
}

export function localPhoneShown(e164: string) {
  const digits = e164.replace(/^\+63/, '');
  return /^9\d{9}$/.test(digits)
    ? `0${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`
    : e164;
}
