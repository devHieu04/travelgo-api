/**
 * Chuẩn hoá số di động Việt Nam về E.164 (+84xxxxxxxxx).
 * Nhận "0901 234 567", "0901-234-567", "84901234567", "+84901234567".
 * Trả null nếu không phải số di động VN hợp lệ (đầu 3, 5, 7, 8, 9 sau mã vùng).
 */
export function normalizeVnPhone(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 32) return null;
  const compact = input.replace(/[\s.()-]/g, '');
  let national: string;
  if (/^\+84\d+$/.test(compact)) national = compact.slice(3);
  else if (/^84\d{9}$/.test(compact)) national = compact.slice(2);
  else if (/^0\d{9}$/.test(compact)) national = compact.slice(1);
  else return null;
  if (!/^[35789]\d{8}$/.test(national)) return null;
  return `+84${national}`;
}

/** +84901234567 -> 0901 *** 567, để hiển thị hoặc ghi log. */
export function maskPhone(e164: string): string {
  const national = `0${e164.slice(3)}`;
  return `${national.slice(0, 4)} *** ${national.slice(-3)}`;
}
