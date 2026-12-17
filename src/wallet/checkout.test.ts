import { describe, expect, test } from 'vitest';
import { safeCheckoutUrl } from './checkout';

describe('the payment page address', () => {
  test.each([
    ['https://pay.example.com/checkout/abc', true],
    ['http://localhost:8000/fake-gateway/checkout/x?signature=1', true],
    ['http://bayanihan-api.test/fake-gateway/checkout/x', true],
    ['http://pay.example.com/checkout/abc', false],
    ['javascript:alert(1)', false],
    ['data:text/html,hi', false],
    ['/fake-gateway/checkout/x', false],
    [null, false],
  ])('%s is opened: %s', (url, opened) => {
    expect(safeCheckoutUrl(url) !== null).toBe(opened);
  });
});
