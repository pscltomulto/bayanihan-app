// A reserved fake range, +63 900 000 xxxx: never a real subscriber. Each spec file takes its own hundred.
export function phone(block: number, index: number) {
  if (block < 0 || block > 99 || index < 0 || index > 99) throw new Error('Phone out of range');
  return `0900000${String(block).padStart(2, '0')}${String(index).padStart(2, '0')}`;
}

export function phoneDigits(local: string) {
  return local.slice(1);
}
