import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { ApiError } from '@/api/errors';

function firstMessage(value: unknown) {
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return typeof value === 'string' ? value : null;
}

// Puts a 422's messages on their fields and returns what belongs in the form alert, if anything.
export function applyApiErrors<T extends FieldValues>(
  form: Pick<UseFormReturn<T>, 'setError' | 'setFocus'>,
  error: unknown,
  fields: readonly Path<T>[],
): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status !== 422) return error.message;

  const leftover: string[] = [];
  const invalid: Path<T>[] = [];
  for (const [key, value] of Object.entries(error.errors)) {
    const message = firstMessage(value);
    if (!message) continue;
    const field = fields.find((name) => name === key);
    if (field) {
      form.setError(field, { type: 'server', message });
      invalid.push(field);
    } else {
      leftover.push(message);
    }
  }

  const first = fields.find((name) => invalid.includes(name));
  if (first) form.setFocus(first);
  if (leftover.length > 0) return leftover.join(' ');
  return invalid.length > 0 ? null : error.message;
}
