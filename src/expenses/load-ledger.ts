import type { EntityManager } from 'typeorm';
import { TripMember } from '../trips/trip-member.entity.js';
import { Expense } from './expense.entity.js';
import { computeLedger } from './ledger.js';
import { Settlement } from './settlement.entity.js';

/** Đọc sổ chi của chuyến trong transaction hiện tại (bỏ dòng đã xoá mềm). */
export async function loadLedger(manager: EntityManager, tripId: string) {
  const [members, expenses, settlements] = await Promise.all([
    manager.find(TripMember, {
      where: { tripId },
      order: { createdAt: 'ASC', id: 'ASC' },
    }),
    manager.find(Expense, { where: { tripId }, relations: { shares: true } }),
    manager.findBy(Settlement, { tripId }),
  ]);
  return computeLedger(members, expenses, settlements);
}
