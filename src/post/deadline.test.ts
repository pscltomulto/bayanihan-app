import { describe, expect, test } from 'vitest';
import { checkDeadline, deadlineAt, deadlineLabel, manilaParts, pickerBounds } from './deadline';

// Wed 25 Nov 2026, 9:41 AM in Dumaguete (UTC+8).
const now = Date.parse('2026-11-25T01:41:00Z');

describe('the deadline', () => {
  test('is sent as UTC with seconds and no milliseconds', () => {
    expect(deadlineAt('2026-11-26T17:00')).toBe('2026-11-26T09:00:00Z');
    expect(deadlineAt('2026-11-26T07:30')).toBe('2026-11-25T23:30:00Z');
  });

  test('reads the Dumaguete date and time of a moment', () => {
    expect(manilaParts(now)).toEqual({ date: '2026-11-25', time: '09:41' });
    expect(manilaParts(Date.parse('2026-11-25T17:30:00Z'))).toEqual({
      date: '2026-11-26',
      time: '01:30',
    });
  });

  test('the pickers allow 1 hour to 30 days from now', () => {
    expect(pickerBounds(now)).toEqual({
      minDate: '2026-11-25',
      maxDate: '2026-12-25',
      latest: 'Fri, 25 Dec, 9:41 AM',
    });
  });

  test('a time under 1 hour or past 30 days is refused, and a blank one asked for', () => {
    expect(checkDeadline('', now)).toBe('missing');
    expect(checkDeadline('2026-11-25T', now)).toBe('missing');
    expect(checkDeadline('2026-11-25T10:15', now)).toBe('soon');
    expect(checkDeadline('2026-11-25T10:41', now)).toBeUndefined();
    expect(checkDeadline('2026-12-25T09:41', now)).toBeUndefined();
    expect(checkDeadline('2026-12-25T09:42', now)).toBe('late');
  });

  test('is named the way the form says it', () => {
    expect(deadlineLabel('2026-11-26T17:00')).toBe('Thu, 26 Nov, 5:00 PM');
  });
});
