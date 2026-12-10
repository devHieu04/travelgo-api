import { BadRequestException, NotFoundException } from '@nestjs/common';
import { IsNull, type EntityManager } from 'typeorm';
import { TripMember } from './trip-member.entity.js';
import { Trip } from './trip.entity.js';

export const uuidPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export async function memberFor(
  manager: EntityManager,
  tripId: string,
  userId: string,
): Promise<TripMember> {
  const member = await manager.findOneBy(TripMember, {
    tripId,
    userId,
    removedAt: IsNull(),
  });
  if (!member) throw new NotFoundException('Không tìm thấy chuyến đi.');
  return member;
}

export async function lockedTrip(
  manager: EntityManager,
  id: string,
): Promise<Trip> {
  const trip = await manager.findOne(Trip, {
    where: { id },
    lock: { mode: 'pessimistic_write' },
  });
  if (!trip) throw new NotFoundException('Không tìm thấy chuyến đi.');
  return trip;
}

export function readPayload(
  body: unknown,
  fields: readonly string[],
): Record<string, unknown> {
  if (
    typeof body !== 'object' ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !fields.includes(key))
  ) {
    throw new BadRequestException('Dữ liệu gửi lên không hợp lệ.');
  }
  return body as Record<string, unknown>;
}

export function requireId(value: unknown): string {
  if (typeof value !== 'string' || !uuidPattern.test(value))
    throw new BadRequestException('Định danh không hợp lệ.');
  return value.toLowerCase();
}
