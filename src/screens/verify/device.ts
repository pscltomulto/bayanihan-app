// A phone or tablet with a camera API; on a computer the upload path opens directly (decision 0003 #9.1).
export function canUseCamera() {
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse && typeof navigator.mediaDevices?.getUserMedia === 'function';
}
