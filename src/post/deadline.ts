import { rules } from './rules';

// Dumaguete has no daylight saving, so the form's local date and time are always UTC+8.
const offset = '+08:00';
const hour = 3_600_000;

export function manilaParts(ms: number) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ms);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

function moment(local: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ? Date.parse(`${local}:00${offset}`) : NaN;
}

export function deadlineAt(local: string) {
  return new Date(moment(local)).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function label(ms: number) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).formatToParts(ms);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
  }).format(ms);
  return `${get('weekday')}, ${get('day')} ${get('month')}, ${time}`;
}

export function deadlineLabel(local: string) {
  return label(moment(local));
}

const earliest = (now: number) => now + rules.deadlineMinHours * hour;
const latest = (now: number) => now + rules.deadlineMaxDays * 24 * hour;

export function pickerBounds(now: number) {
  return {
    minDate: manilaParts(earliest(now)).date,
    maxDate: manilaParts(latest(now)).date,
    latest: label(latest(now)),
  };
}

export function checkDeadline(local: string, now: number) {
  const at = moment(local);
  if (Number.isNaN(at)) return 'missing' as const;
  if (at < earliest(now)) return 'soon' as const;
  if (at > latest(now)) return 'late' as const;
  return undefined;
}
