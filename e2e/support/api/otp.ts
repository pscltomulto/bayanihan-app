import { openSync, readSync, closeSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { apiDir } from './env';

const logFile = join(apiDir, 'storage/logs/laravel.log');

export function logMark() {
  try {
    return statSync(logFile).size;
  } catch {
    return 0;
  }
}

// The log driver writes "OTP for <phone>: <code>" with the phone redacted, inside the request (sync queue).
export function codeSince(mark: number) {
  const size = logMark();
  const length = size - mark;
  if (length <= 0) throw new Error('No sign-in code was logged by the API since the mark.');
  const buffer = Buffer.alloc(length);
  const file = openSync(logFile, 'r');
  try {
    readSync(file, buffer, 0, length, mark);
  } finally {
    closeSync(file);
  }
  const codes = [...buffer.toString('utf8').matchAll(/OTP for \[redacted\]: (\d{6})/g)];
  const code = codes.at(-1)?.[1];
  if (!code) throw new Error('The API logged no "OTP for [redacted]: <code>" line since the mark.');
  return code;
}
