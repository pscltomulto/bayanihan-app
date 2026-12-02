// The field shows "917 555 0123" after the +63 prefix; the API takes 09XXXXXXXXX.
export function phoneDigits(input: string) {
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('63')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export function formatPhone(input: string) {
  const digits = phoneDigits(input);
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)].filter(Boolean).join(' ');
}

export function localPhone(digits: string) {
  return `0${digits}`;
}
