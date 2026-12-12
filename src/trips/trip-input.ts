import { BadRequestException } from '@nestjs/common';
import { uuidPattern } from './trip-access.js';

/** Trần cho mọi số tiền (đồng): 1.000 tỷ, đủ xa để cộng dồn vẫn an toàn. */
export const MAX_MONEY = 1_000_000_000_000;
export const MAX_TRIP_DAYS = 30;

export function tripTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim() : '';
  if (!title || Array.from(title).length > 200)
    throw new BadRequestException('Tên chuyến phải có từ 1 đến 200 ký tự.');
  return title;
}

export function tripDays(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_TRIP_DAYS
  )
    throw new BadRequestException(`Số ngày phải từ 1 đến ${MAX_TRIP_DAYS}.`);
  return value;
}

/** `YYYY-MM-DD` có thật trên lịch, hoặc null để bỏ ngày. */
export function tripDate(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException('Ngày đi phải có dạng YYYY-MM-DD.');
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new BadRequestException('Ngày đi không hợp lệ.');
  return value;
}

export function moneyOrNull(value: unknown, label: string): number | null {
  if (value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_MONEY
  )
    throw new BadRequestException(
      `${label} phải là số nguyên đồng từ 0 đến ${MAX_MONEY.toLocaleString('vi-VN')}.`,
    );
  return value;
}

export function optionalId(value: unknown, label: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !uuidPattern.test(value))
    throw new BadRequestException(`${label} không hợp lệ.`);
  return value.toLowerCase();
}
