import { maskPhone, normalizeVnPhone } from './phone.js';

describe('normalizeVnPhone', () => {
  it.each([
    ['0901234567', '+84901234567'],
    ['0901 234 567', '+84901234567'],
    ['090-123-4567', '+84901234567'],
    ['84901234567', '+84901234567'],
    ['+84901234567', '+84901234567'],
    ['+84 32 123 4567', '+84321234567'],
    ['0812345678', '+84812345678'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeVnPhone(input)).toBe(expected);
  });

  it.each([
    '',
    '090123456', // thiếu số
    '09012345678', // thừa số
    '0201234567', // đầu số cố định
    '+1 415 555 0100',
    'abc',
    123,
    null,
  ])('rejects %s', (input) => {
    expect(normalizeVnPhone(input)).toBeNull();
  });
});

describe('maskPhone', () => {
  it('chỉ để lộ đầu và cuối số', () => {
    expect(maskPhone('+84901234567')).toBe('0901 *** 567');
  });
});
