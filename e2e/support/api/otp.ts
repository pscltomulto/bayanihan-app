import { openSync, readSync, closeSync, statSync } from 'node:fs';
import { e2eLog as logFile } from './env';

export function logMark() {
  try {
    return statSync(logFile).size;
  } catch {
    return 0;
  }
}

function textSince(mark: number) {
  const length = logMark() - mark;
  if (length <= 0) return '';
  const buffer = Buffer.alloc(length);
  const file = openSync(logFile, 'r');
  try {
    readSync(file, buffer, 0, length, mark);
  } finally {
    closeSync(file);
  }
  return buffer.toString('utf8');
}

// The log driver writes "OTP for <phone>: <code>" with the phone redacted, inside the request (sync queue).
export function codesSince(mark: number) {
  return [...textSince(mark).matchAll(/OTP for \[redacted\]: (\d{6})/g)].map((match) => match[1]!);
}

export function codeSince(mark: number) {
  const code = codesSince(mark).at(-1);
  if (!code) throw new Error('The API logged no "OTP for [redacted]: <code>" line since the mark.');
  return code;
}
