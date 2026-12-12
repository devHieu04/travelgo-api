import { BadRequestException } from '@nestjs/common';

export type BankAccount = {
  bin: string;
  accountNumber: string;
  accountName: string;
};

/** "Nguyễn Thị Đào" -> "NGUYEN THI DAO" (VietQR yêu cầu chữ hoa không dấu). */
export function toVietQrName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** `null` xoá thông tin ngân hàng; object phải đủ cả ba trường. */
export function parseBankAccount(value: unknown): BankAccount | null {
  if (value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Thông tin ngân hàng không hợp lệ.');
  const keys = Object.keys(value);
  if (
    keys.length !== 3 ||
    !['bin', 'accountNumber', 'accountName'].every((k) => keys.includes(k))
  )
    throw new BadRequestException(
      'Cần mã ngân hàng, số tài khoản và tên chủ tài khoản.',
    );
  const { bin, accountNumber, accountName } = value as Record<string, unknown>;
  if (typeof bin !== 'string' || !/^\d{6}$/.test(bin))
    throw new BadRequestException('Mã ngân hàng (BIN) gồm 6 chữ số.');
  const number =
    typeof accountNumber === 'string' ? accountNumber.replace(/\s/g, '') : '';
  if (!/^[0-9A-Za-z]{4,19}$/.test(number))
    throw new BadRequestException(
      'Số tài khoản gồm 4 đến 19 chữ số hoặc chữ cái.',
    );
  const name = typeof accountName === 'string' ? toVietQrName(accountName) : '';
  if (!/^[A-Z0-9 ]{1,50}$/.test(name))
    throw new BadRequestException(
      'Tên chủ tài khoản tối đa 50 ký tự, chỉ gồm chữ và số.',
    );
  return { bin, accountNumber: number.toUpperCase(), accountName: name };
}

export function bankOf(user: {
  bankBin: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
}): BankAccount | null {
  return user.bankBin && user.bankAccountNumber && user.bankAccountName
    ? {
        bin: user.bankBin,
        accountNumber: user.bankAccountNumber,
        accountName: user.bankAccountName,
      }
    : null;
}
