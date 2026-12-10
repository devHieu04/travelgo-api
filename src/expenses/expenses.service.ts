import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DataSource,
  In,
  IsNull,
  QueryFailedError,
  type EntityManager,
} from 'typeorm';
import {
  ExpenseCategory,
  SplitMethod,
  TripMemberRole,
  TripStatus,
} from '../database/enums.js';
import { ItineraryItem } from '../trips/itinerary-item.entity.js';
import {
  lockedTrip,
  memberFor,
  readPayload,
  requireId,
} from '../trips/trip-access.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { Trip } from '../trips/trip.entity.js';
import { ExpenseShare } from './expense-share.entity.js';
import { Expense } from './expense.entity.js';
import { Settlement } from './settlement.entity.js';

const fields = [
  'title',
  'amount',
  'paidByMemberId',
  'memberIds',
  'splitMethod',
  'shares',
  'category',
  'spentAt',
  'note',
];
type Share = { memberId: string; amount: number };

function money(value: unknown, min: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min)
    throw new BadRequestException('Số tiền VND không hợp lệ.');
  return value;
}

function amountWithBounds(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result))
    throw new ServiceUnavailableException('Số dư vượt phạm vi hiển thị.');
  return result;
}

function parseExpense(input: Record<string, unknown>) {
  if (
    typeof input.title !== 'string' ||
    !input.title.trim() ||
    Array.from(input.title.trim()).length > 200 ||
    !Array.isArray(input.memberIds) ||
    input.memberIds.length < 1 ||
    input.memberIds.length > 100 ||
    (input.splitMethod !== SplitMethod.Equal &&
      input.splitMethod !== SplitMethod.Exact)
  )
    throw new BadRequestException('Dữ liệu khoản chi không hợp lệ.');
  const memberIds: string[] = input.memberIds.map(requireId).sort();
  if (new Set(memberIds).size !== memberIds.length)
    throw new BadRequestException('Mỗi thành viên chỉ có một phần chia.');
  const amount = money(input.amount, 1);
  const paidByMemberId = requireId(input.paidByMemberId);
  const category = input.category ?? ExpenseCategory.Other;
  if (!Object.values(ExpenseCategory).includes(category as ExpenseCategory))
    throw new BadRequestException('Danh mục khoản chi không hợp lệ.');
  let spentAt: Date | undefined;
  if (input.spentAt !== undefined) {
    if (
      typeof input.spentAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(
        input.spentAt,
      ) ||
      !Number.isFinite(Date.parse(input.spentAt))
    )
      throw new BadRequestException('Thời gian chi không hợp lệ.');
    spentAt = new Date(input.spentAt);
  }
  if (
    input.note !== undefined &&
    input.note !== null &&
    (typeof input.note !== 'string' || input.note.length > 1000)
  )
    throw new BadRequestException('Ghi chú khoản chi không hợp lệ.');
  const values = {
    title: input.title.trim(),
    amount,
    paidByMemberId,
    splitMethod: input.splitMethod,
    category: category as ExpenseCategory,
    note: typeof input.note === 'string' ? input.note : null,
  };
  let shares: Share[];
  if (input.splitMethod === SplitMethod.Equal) {
    if (input.shares !== undefined)
      throw new BadRequestException('Phần chia đều do hệ thống tính.');
    const base = Math.floor(amount / memberIds.length);
    const remainder = amount % memberIds.length;
    shares = memberIds.map((memberId, index) => ({
      memberId,
      amount: base + (index < remainder ? 1 : 0),
    }));
  } else {
    if (
      !Array.isArray(input.shares) ||
      input.shares.length !== memberIds.length
    )
      throw new BadRequestException('Thiếu phần chia của thành viên.');
    shares = input.shares
      .map((value: unknown) => {
        const row = readPayload(value, ['memberId', 'amount']);
        return {
          memberId: requireId(row.memberId),
          amount: money(row.amount, 0),
        };
      })
      .sort((a, b) =>
        a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0,
      );
    if (
      shares.some(({ memberId }, index) => memberId !== memberIds[index]) ||
      shares.reduce((sum, share) => sum + BigInt(share.amount), 0n) !==
        BigInt(amount)
    ) {
      throw new BadRequestException('Tổng phần chia phải bằng khoản chi.');
    }
  }
  return { values, spentAt, shares };
}

function expenseView(expense: Expense, shares: Share[] = expense.shares) {
  const {
    id,
    title,
    paidByMemberId,
    amount,
    currency,
    category,
    splitMethod,
    spentAt,
    note,
  } = expense;
  return {
    id,
    title,
    paidByMemberId,
    amount,
    currency,
    category,
    splitMethod,
    spentAt,
    note,
    shares: shares
      .map(({ memberId, amount }) => ({ memberId, amount }))
      .sort((a, b) => a.memberId.localeCompare(b.memberId)),
  };
}

async function readExpenses(manager: EntityManager, tripId: string) {
  return manager.find(Expense, {
    where: { tripId },
    relations: { shares: true },
    order: { spentAt: 'DESC', id: 'ASC' },
  });
}

@Injectable()
export class ExpensesService {
  constructor(private readonly db: DataSource) {}

  async list(tripId: string, userId: string) {
    await memberFor(this.db.manager, tripId, userId);
    return (await readExpenses(this.db.manager, tripId)).map((expense) =>
      expenseView(expense),
    );
  }

  async budget(tripId: string, userId: string) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      await memberFor(manager, tripId, userId);
      const trip = await manager.findOneBy(Trip, { id: tripId });
      if (!trip) throw new NotFoundException('Không tìm thấy chuyến đi.');
      const members = await manager.find(TripMember, {
        where: { tripId },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
      const balances = new Map(
        members.map(({ id, displayName }) => [
          id,
          {
            memberId: id,
            displayName,
            balance: 0n,
            settledPaid: 0n,
            settledReceived: 0n,
          },
        ]),
      );
      const expenses = await readExpenses(manager, tripId);
      let spentTotal = 0n;
      for (const expense of expenses) {
        const payer = balances.get(expense.paidByMemberId);
        if (
          !payer ||
          !Number.isSafeInteger(expense.amount) ||
          expense.amount <= 0 ||
          expense.shares.some(
            ({ memberId, amount }) =>
              !balances.has(memberId) ||
              !Number.isSafeInteger(amount) ||
              amount < 0,
          ) ||
          expense.shares.reduce(
            (sum, { amount }) => sum + BigInt(amount),
            0n,
          ) !== BigInt(expense.amount)
        )
          continue;
        payer.balance += BigInt(expense.amount);
        spentTotal += BigInt(expense.amount);
        for (const share of expense.shares)
          balances.get(share.memberId)!.balance -= BigInt(share.amount);
      }
      const settlements = await manager.findBy(Settlement, { tripId });
      for (const settlement of settlements) {
        const from = balances.get(settlement.fromMemberId);
        const to = balances.get(settlement.toMemberId);
        if (
          !from ||
          !to ||
          from === to ||
          !Number.isSafeInteger(settlement.amount) ||
          settlement.amount <= 0
        )
          continue;
        const amount = BigInt(settlement.amount);
        from.balance += amount;
        from.settledPaid += amount;
        to.balance -= amount;
        to.settledReceived += amount;
      }
      const items = await manager.find(ItineraryItem, {
        where: { tripId },
        select: { estCostPerPerson: true },
      });
      const costs = items.flatMap(({ estCostPerPerson }) =>
        estCostPerPerson === null ? [] : [estCostPerPerson],
      );
      const estimatedPerPerson = costs.length
        ? amountWithBounds(
            costs.reduce((sum, value) => sum + BigInt(value), 0n),
          )
        : null;
      return {
        budgetPerPerson: trip.budgetPerPerson,
        estimatedPerPerson,
        spentTotal: amountWithBounds(spentTotal),
        balances: [...balances.values()].map(
          ({
            memberId,
            displayName,
            balance,
            settledPaid,
            settledReceived,
          }) => ({
            memberId,
            displayName,
            balance: amountWithBounds(balance),
            settledPaid: amountWithBounds(settledPaid),
            settledReceived: amountWithBounds(settledReceived),
          }),
        ),
      };
    });
  }

  async save(
    tripId: string,
    userId: string,
    body: unknown,
    expenseId?: string,
  ) {
    const input = readPayload(body, expenseId ? fields : ['id', ...fields]);
    const id = expenseId ?? requireId(input.id);
    const { values, spentAt, shares } = parseExpense(input);
    try {
      return await this.db.transaction(async (manager) => {
        const trip = await lockedTrip(manager, tripId);
        const member = await memberFor(manager, tripId, userId);
        const owner = member.role === TripMemberRole.Owner;
        if (
          trip.status === TripStatus.Cancelled ||
          (!owner && values.paidByMemberId !== member.id)
        )
          throw new ForbiddenException('Bạn không được ghi khoản chi này.');
        const existing = await manager.findOne(Expense, {
          where: { id },
          relations: { shares: true },
          withDeleted: true,
        });
        if (
          expenseId &&
          (!existing || existing.tripId !== tripId || existing.deletedAt)
        )
          throw new NotFoundException('Không tìm thấy khoản chi.');
        if (existing && !expenseId) {
          if (
            existing.tripId !== tripId ||
            existing.deletedAt ||
            existing.createdByMemberId !== member.id ||
            Object.entries(values).some(
              ([key, value]) => existing[key as keyof typeof values] !== value,
            ) ||
            (spentAt && existing.spentAt.getTime() !== spentAt.getTime()) ||
            JSON.stringify(expenseView(existing).shares) !==
              JSON.stringify(expenseView(existing, shares).shares)
          ) {
            throw new ConflictException(
              'UUID khoản chi đã được dùng với dữ liệu khác.',
            );
          }
          return expenseView(existing);
        }
        if (existing && !owner && existing.createdByMemberId !== member.id)
          throw new ForbiddenException(
            'Bạn không được sửa khoản chi của người khác.',
          );
        const selected = [
          ...new Set([
            values.paidByMemberId,
            ...shares.map(({ memberId }) => memberId),
          ]),
        ];
        const validMembers = await manager.countBy(TripMember, {
          id: In(selected),
          tripId,
          removedAt: IsNull(),
        });
        if (validMembers !== selected.length)
          throw new BadRequestException(
            'Người trả và người chia phải thuộc chuyến này.',
          );
        let expense: Expense;
        if (existing) {
          await manager.update(
            Expense,
            { id, tripId },
            { ...values, spentAt: spentAt ?? existing.spentAt },
          );
          await manager.delete(ExpenseShare, { expenseId: id });
          expense = Object.assign(existing, values, {
            spentAt: spentAt ?? existing.spentAt,
          });
        } else {
          expense = await manager.save(
            manager.create(Expense, {
              ...values,
              id,
              tripId,
              currency: 'VND',
              spentAt: spentAt ?? new Date(),
              createdByMemberId: member.id,
            }),
          );
        }
        await manager.insert(
          ExpenseShare,
          shares.map((share) => ({ ...share, expenseId: id })),
        );
        return expenseView(expense, shares);
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      )
        throw new ConflictException('UUID khoản chi đã được dùng.');
      throw error;
    }
  }
}
