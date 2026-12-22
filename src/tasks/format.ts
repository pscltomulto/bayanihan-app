import i18next from 'i18next';
import { clock, locale } from '@/lib/format';

const zone = 'Asia/Manila';
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function points(value: number) {
  return whole.format(value);
}

// 1 point = ₱1, so both are shown; read aloud as words, not "P H P" (A10).
export function pointsSpoken(value: number) {
  return i18next.t('task.pointsSpoken', { count: value, n: points(value) });
}

export function distance(km: number) {
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

function manilaDay(value: number) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}

export function dayOffset(iso: string, now: number) {
  const day = (value: number) => Date.parse(`${manilaDay(value)}T00:00:00Z`);
  return Math.round((day(Date.parse(iso)) - day(now)) / 86_400_000);
}

export function weekdayDate(iso: string) {
  const parts = new Intl.DateTimeFormat(locale('en-GB'), {
    timeZone: zone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')}`;
}

// The card: "Today, 5:00 PM", "Tomorrow, 9:00 AM", otherwise "Sat 28 Nov" (u2 §1).
export function deadlineShort(iso: string, now = Date.now()) {
  const offset = dayOffset(iso, now);
  if (offset === 0) return i18next.t('dates.today', { time: clock(iso) });
  if (offset === 1) return i18next.t('dates.tomorrow', { time: clock(iso) });
  return weekdayDate(iso);
}

// The task page always names the time: "Tomorrow, 9:00 AM", "Sat 28 Nov, 9:00 AM".
export function deadlineLong(iso: string, now = Date.now()) {
  const offset = dayOffset(iso, now);
  if (offset === 0 || offset === 1) return deadlineShort(iso, now);
  return `${weekdayDate(iso)}, ${clock(iso)}`;
}

export function firstName(name: string | null | undefined) {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

export function initials(name: string | null) {
  const words = (name ?? '')
    .replace(/[^\p{L}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');
}
